// What there is to work out about a graph.
import { Oops } from '../scene'
import type { Edge } from '../read'
import { upTo } from '../read'

export interface G { n: number; names: string[]; edges: { a: number; b: number; w: number }[]; to: boolean; next: { to: number; w: number; e: number }[][] }
/** Neighbours come in the order of their names, as questions usually ask. */
export function graphOf(names: string[], edges: Edge[], to: boolean): G {
  const at = new Map(names.map((s, i) => [s, i])), list = edges.map(e => ({ a: at.get(e.a)!, b: at.get(e.b)!, w: e.w ?? 1 })), next: G['next'] = names.map(() => [])
  list.forEach((e, i) => { next[e.a].push({ to: e.b, w: e.w, e: i }); if (!to && e.a !== e.b) next[e.b].push({ to: e.a, w: e.w, e: i }) })
  for (const l of next) l.sort((x, y) => x.to - y.to)
  return { n: names.length, names, edges: list, to, next }
}
export function bfs(g: G, s: number) { const far = upTo(g.n).map(() => Infinity), up = upTo(g.n).map(() => -1), tree = new Set<number>(), q = [s]; far[s] = 0; for (let i = 0; i < q.length; i++) for (const { to, e } of g.next[q[i]]) if (far[to] === Infinity) { far[to] = far[q[i]] + 1; up[to] = q[i]; tree.add(e); q.push(to) } return { order: q, far, up, tree } }
export type Way = 'tree' | 'back' | 'forward' | 'cross'
/** Depth first from s, and then from whatever is left. */
export function dfs(g: G, s: number, all = true) {
  const start = upTo(g.n).map(() => 0), end = upTo(g.n).map(() => 0), up = upTo(g.n).map(() => -1), order: number[] = [], kind = new Map<number, Way>(), post: number[] = []
  let t = 0
  const go = (v: number, by: number) => { start[v] = ++t; order.push(v); for (const { to, e } of g.next[v]) { if (e === by || (!g.to && kind.has(e))) continue; if (!start[to]) { kind.set(e, 'tree'); up[to] = v; go(to, e) } else kind.set(e, !end[to] ? 'back' : start[to] > start[v] ? 'forward' : 'cross') } end[v] = ++t; post.push(v) }
  go(s, -1); if (all) for (const v of upTo(g.n)) if (!start[v]) go(v, -1)
  return { order, start, end, up, kind, post }
}
export function parts(g: G): number[][] { const seen = new Set<number>(), out: number[][] = [], both = { ...g, to: false, next: graphOf(g.names, g.edges.map(e => ({ a: g.names[e.a], b: g.names[e.b], to: false })), false).next }; for (const v of upTo(g.n)) if (!seen.has(v)) { const l = bfs(both, v).order; l.forEach(x => seen.add(x)); out.push(l) } return out }
/** Nodes that can all reach one another, as Kosaraju finds them. Edges between the parts only lead from earlier ones to later ones. */
export function strong(g: G): number[][] {
  const back = upTo(g.n).map(v => g.edges.filter(e => e.b === v).map(e => e.a)), seen = new Set<number>(), out: number[][] = []
  for (const v of [...dfs(g, 0).post].reverse()) { if (seen.has(v)) continue; const part: number[] = [], go = (x: number) => { seen.add(x); part.push(x); for (const y of back[x]) if (!seen.has(y)) go(y) }; go(v); out.push(part.sort((a, b) => a - b)) }
  return out
}
/** Taking out nodes that nothing leads to, the first by name each time. Shorter than n if there is a cycle. */
export function topo(g: G): { order: number[]; ways: number } {
  const deg = upTo(g.n).map(v => g.edges.filter(e => e.b === v).length), left = [...deg], order: number[] = []
  for (;;) { const v = upTo(g.n).find(x => left[x] === 0 && !order.includes(x)); if (v === undefined) break; order.push(v); for (const { to } of g.next[v]) left[to]-- }
  // How many orders there are, counted over every set that could have been taken out so far.
  const need = upTo(g.n).map(v => g.edges.filter(e => e.b === v).reduce((m, e) => m | (1 << e.a), 0)), memo = new Map<number, number>([[(1 << g.n) - 1, 1]]), go = (m: number): number => { let c = memo.get(m); if (c === undefined) { c = 0; for (const v of upTo(g.n)) if (!(m & (1 << v)) && (need[v] & m) === need[v]) c += go(m | (1 << v)); memo.set(m, c) } return c }
  return { order, ways: order.length === g.n ? go(0) : 0 }
}
export interface Row { take: number | null; d: number[]; up: number[]; done: number[] }
export function dijkstra(g: G, s: number): { rows: Row[]; tree: Set<number> } {
  const d = upTo(g.n).map(() => Infinity), up = upTo(g.n).map(() => -1), by = upTo(g.n).map(() => -1), done: number[] = [], rows: Row[] = []
  d[s] = 0; rows.push({ take: null, d: [...d], up: [...up], done: [] })
  for (;;) { let v = -1; for (const x of upTo(g.n)) if (!done.includes(x) && d[x] < Infinity && (v < 0 || d[x] < d[v])) v = x; if (v < 0) break; done.push(v); for (const { to, w, e } of g.next[v]) if (!done.includes(to) && d[v] + w < d[to]) { d[to] = d[v] + w; up[to] = v; by[to] = e } rows.push({ take: v, d: [...d], up: [...up], done: [...done] }) }
  return { rows, tree: new Set(by.filter(e => e >= 0)) }
}
/** All edges once in each round, in the order they were typed. */
export function bellman(g: G, s: number): { rows: number[][]; up: number[]; loop: boolean } {
  const d = upTo(g.n).map(() => Infinity), up = upTo(g.n).map(() => -1), rows: number[][] = [], es = g.to ? g.edges : g.edges.flatMap(e => [e, { a: e.b, b: e.a, w: e.w }])
  d[s] = 0; rows.push([...d])
  for (let i = 1; i < g.n; i++) { let any = false; for (const e of es) if (d[e.a] + e.w < d[e.b]) { d[e.b] = d[e.a] + e.w; up[e.b] = e.a; any = true } rows.push([...d]); if (!any) break }
  return { rows, up, loop: es.some(e => d[e.a] + e.w < d[e.b]) }
}
export function floyd(g: G): number[][][] { let d = upTo(g.n).map(i => upTo(g.n).map(j => (i === j ? 0 : Infinity))); for (const e of g.edges) { if (e.w < d[e.a][e.b]) d[e.a][e.b] = e.w; if (!g.to && e.w < d[e.b][e.a]) d[e.b][e.a] = e.w } const out = [d]; for (const k of upTo(g.n)) { d = d.map((r, i) => r.map((x, j) => Math.min(x, out[k][i][k] + out[k][k][j]))); out.push(d) } return out }
/** Lightest first, leaving out what would close a cycle. */
export function kruskal(g: G): { list: { e: number; in: boolean }[]; tree: Set<number>; w: number } {
  const home = upTo(g.n), find = (x: number): number => (home[x] === x ? x : find(home[x])), tree = new Set<number>(), list = g.edges.map((e, i) => ({ e: i, w: e.w })).sort((x, y) => x.w - y.w || x.e - y.e).map(({ e }) => { const a = find(g.edges[e].a), b = find(g.edges[e].b), ok = a !== b; if (ok) { home[a] = b; tree.add(e) } return { e, in: ok } })
  return { list, tree, w: [...tree].reduce((s, e) => s + g.edges[e].w, 0) }
}
export function prim(g: G, s: number): { took: { e: number; v: number }[]; tree: Set<number>; w: number } {
  const seen = new Set([s]), took: { e: number; v: number }[] = []
  for (;;) { let best: { e: number; v: number; w: number } | null = null; for (const u of seen) for (const { to, w, e } of g.next[u]) if (!seen.has(to) && (!best || w < best.w || (w === best.w && to < best.v))) best = { e, v: to, w }; if (!best) break; seen.add(best.v); took.push(best) }
  return { took, tree: new Set(took.map(t => t.e)), w: took.reduce((a, t) => a + g.edges[t.e].w, 0) }
}
/** The determinant of a matrix of whole numbers, without rounding (Bareiss). */
export function detInt(m: number[][]): bigint { const a = m.map(r => r.map(x => BigInt(Math.round(x)))), n = a.length; let sign = 1n, prev = 1n; for (let k = 0; k < n - 1; k++) { if (a[k][k] === 0n) { const s = a.findIndex((r, i) => i > k && r[k] !== 0n); if (s < 0) return 0n; [a[k], a[s]] = [a[s], a[k]]; sign = -sign } for (let i = k + 1; i < n; i++) for (let j = k + 1; j < n; j++) a[i][j] = (a[i][j] * a[k][k] - a[i][k] * a[k][j]) / prev; prev = a[k][k] } return n ? sign * a[n - 1][n - 1] : 1n }
/** By Kirchhoff's theorem. */
export function trees(g: G): bigint { if (g.n < 2) return 1n; const L = upTo(g.n).map(() => new Array<number>(g.n).fill(0)); for (const e of g.edges) if (e.a !== e.b) { L[e.a][e.a]++; L[e.b][e.b]++; L[e.a][e.b]--; L[e.b][e.a]-- } return detInt(L.slice(1).map(r => r.slice(1))) }
const near = (g: G) => { const m = upTo(g.n).map(() => new Set<number>()); for (const e of g.edges) if (e.a !== e.b) { m[e.a].add(e.b); m[e.b].add(e.a) } return m }
/** Fewest colours, with one such colouring. */
export function colouring(g: G): { k: number; c: number[] } { const m = near(g), by = upTo(g.n).sort((a, b) => m[b].size - m[a].size); for (let k = 1; ; k++) { const c = upTo(g.n).map(() => -1), go = (i: number): boolean => { if (i === by.length) return true; const v = by[i], used = Math.max(-1, ...c); for (let x = 0; x < Math.min(k, used + 2); x++) if (![...m[v]].some(u => c[u] === x)) { c[v] = x; if (go(i + 1)) return true; c[v] = -1 } return false }; if (go(0)) return { k, c } } }
/** As many edges as can be had with no two at one node. */
export function matching(g: G): Set<number> { let best: number[] = []; const es = g.edges.map((e, i) => ({ ...e, i })).filter(e => e.a !== e.b), go = (i: number, used: number, have: number[]) => { if (have.length > best.length) best = have; if (i >= es.length || have.length + Math.min(es.length - i, Math.floor((g.n - 2 * have.length) / 2)) <= best.length) return; const e = es[i], bit = (1 << e.a) | (1 << e.b); if (!(used & bit)) go(i + 1, used | bit, [...have, e.i]); go(i + 1, used, have) }; go(0, 0, []); return new Set(best) }
export const degrees = (g: G) => upTo(g.n).map(v => g.edges.reduce((s, e) => s + (e.a === v ? 1 : 0) + (e.b === v ? 1 : 0), 0))
export function euler(g: G): 'circuit' | 'path' | 'no' { const d = degrees(g), busy = parts(g).filter(p => p.some(v => d[v])); if (busy.length > 1) return 'no'; const odd = d.filter(x => x % 2).length; return odd === 0 ? 'circuit' : odd === 2 ? 'path' : 'no' }
export function hamilton(g: G): 'cycle' | 'path' | 'no' {
  // For every set of nodes, where a way through just these can end. Ways that begin at the first node are enough for a cycle.
  const n = g.n, all = 2 ** n - 1, m = near(g).map(s => [...s].reduce((a, x) => a | (1 << x), 0)), ends = (first: number[]) => { const at = new Uint32Array(2 ** n); for (const s of first) at[1 << s] = 1 << s; for (let set = 1; set <= all; set++) for (let e = at[set]; e; e &= e - 1) { const v = 31 - Math.clz32(e & -e); for (let go = m[v] & ~set; go; go &= go - 1) { const b = go & -go; at[set | b] |= b } } return at[all] }
  return n > 2 && ends([0]) & m[0] ? 'cycle' : ends(upTo(n)) ? 'path' : 'no'
}
/** Nodes and edges without which it falls apart. */
export function weak(g: G): { nodes: number[]; edges: number[] } { const c = parts(g).length, nodes = upTo(g.n).filter(v => { const keep = upTo(g.n).filter(x => x !== v), h = graphOf(keep.map(x => g.names[x]), g.edges.filter(e => e.a !== v && e.b !== v).map(e => ({ a: g.names[e.a], b: g.names[e.b], to: false })), false); return parts(h).length > c }), edges = upTo(g.edges.length).filter(i => parts({ ...g, edges: g.edges.filter((_, j) => j !== i) }).length > c); return { nodes, edges } }

/** Graphs that go by a name. */
export function family(kind: string, n: number, m: number): { names: string[]; edges: [number, number][]; rows?: number } {
  const all = (a: number[]) => a.flatMap((x, i) => a.slice(i + 1).map((y): [number, number] => [x, y])), loop = (k: number, from = 0) => upTo(k).map((i): [number, number] => [from + i, from + ((i + 1) % k)])
  const num = (k: number) => upTo(k).map(i => String(i + 1))
  if (kind === 'K') return { names: num(n), edges: all(upTo(n)) }
  if (kind === 'C') { if (n < 3) throw new Oops('A cycle needs three nodes.'); return { names: num(n), edges: loop(n) } }
  if (kind === 'P') return { names: num(n), edges: upTo(n - 1).map(i => [i, i + 1]) }
  if (kind === 'S') return { names: num(n), edges: upTo(n - 1).map(i => [0, i + 1]) }
  if (kind === 'W') { if (n < 4) throw new Oops('A wheel needs four nodes, one of them in the middle.'); return { names: num(n), edges: [...loop(n - 1, 1).map(([a, b]): [number, number] => [a, b === 1 + (n - 1) ? 1 : b]), ...upTo(n - 1).map((i): [number, number] => [0, i + 1])] } }
  if (kind === 'KK') return { names: num(n + m), edges: upTo(n).flatMap(i => upTo(m).map((j): [number, number] => [i, n + j])), rows: n }
  if (kind === 'Q') { const d = Math.min(4, n); return { names: upTo(2 ** d).map(i => i.toString(2).padStart(d, '0')), edges: upTo(2 ** d).flatMap(i => upTo(d).filter(b => !(i & (1 << b))).map((b): [number, number] => [i, i | (1 << b)])) } }
  if (kind === 'G') return { names: num(n * m), edges: upTo(n * m).flatMap(i => [...(i % m < m - 1 ? [[i, i + 1] as [number, number]] : []), ...(i + m < n * m ? [[i, i + m] as [number, number]] : [])]), rows: n }
  return { names: num(10), edges: [...loop(5), ...upTo(5).map((i): [number, number] => [i, i + 5]), ...upTo(5).map((i): [number, number] => [5 + i, 5 + ((i + 2) % 5)])] }
}
