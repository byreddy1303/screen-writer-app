// Search trees, heaps, B-trees, Huffman's tree and trees of expressions, with what happened on the way.
import { Oops } from '../scene'
import type { Twig } from '../plot'
import { upTo } from '../read'

export interface Bin { k: string; l: Bin | null; r: Bin | null }
export type Key = number | string
export const less = (a: string, b: string) => { const x = Number(a), y = Number(b); return Number.isNaN(x) || Number.isNaN(y) ? a.localeCompare(b, 'en') < 0 : x < y }
export const copy = (t: Bin | null): Bin | null => t && { k: t.k, l: copy(t.l), r: copy(t.r) }
export const high = (t: Bin | null): number => (t ? 1 + Math.max(high(t.l), high(t.r)) : 0)
export const count = (t: Bin | null): number => (t ? 1 + count(t.l) + count(t.r) : 0)
export const tilt = (t: Bin) => high(t.l) - high(t.r)
export const orders = (t: Bin | null) => { const pre: string[] = [], mid: string[] = [], post: string[] = [], level: string[] = []; const go = (x: Bin | null) => { if (x) { pre.push(x.k); go(x.l); mid.push(x.k); go(x.r); post.push(x.k) } }; go(t); const q = t ? [t] : []; for (let i = 0; i < q.length; i++) { level.push(q[i].k); if (q[i].l) q.push(q[i].l!); if (q[i].r) q.push(q[i].r!) } return { pre, mid, post, level } }
/** For drawing. `mark` picks nodes out, `by` writes beside them. */
export const twig = (t: Bin | null, look: (b: Bin) => Partial<Twig> = () => ({})): Twig | null => t && { s: t.k, ...((t.l || t.r) && { kids: [twig(t.l, look), twig(t.r, look)] }), ...look(t) }

/** From a list by levels, with _ where there is no node. */
export function byLevels(list: string[]): Bin | null {
  const none = (s: string | undefined) => s === undefined || /^(_+|-|null|x|\.)$/i.test(s)
  if (none(list[0])) return null
  const root: Bin = { k: list[0], l: null, r: null }, q = [root]
  for (let i = 1; i < list.length && q.length;) { const t = q.shift()!; for (const s of ['l', 'r'] as const) { const x = list[i++]; if (!none(x)) q.push((t[s] = { k: x, l: null, r: null })) } }
  return root
}

/* ---------- search trees ---------- */

export function insert(t: Bin | null, k: string): Bin { if (!t) return { k, l: null, r: null }; if (t.k === k) return t; if (less(k, t.k)) t.l = insert(t.l, k); else t.r = insert(t.r, k); return t }
export function remove(t: Bin | null, k: string, next: boolean): Bin | null {
  if (!t) return null
  if (k !== t.k) { if (less(k, t.k)) t.l = remove(t.l, k, next); else t.r = remove(t.r, k, next); return t }
  if (!t.l || !t.r) return t.l ?? t.r
  let m = next ? t.r : t.l
  while (next ? m.l : m.r) m = (next ? m.l : m.r)!
  t.k = m.k; if (next) t.r = remove(t.r, m.k, next); else t.l = remove(t.l, m.k, next)
  return t
}
export interface Step { what: string; tree: Bin | null; /** Nodes that matter in it. */ mark: string[]; turn?: string }
const right = (t: Bin) => { const l = t.l!; t.l = l.r; l.r = t; return l }, left = (t: Bin) => { const r = t.r!; t.r = r.l; r.l = t; return r }
/** An AVL tree built key by key. Every key gives a step, and one before each turn. */
export function avl(keys: string[], out: string[] = [], next = true): Step[] {
  const steps: Step[] = []
  let root: Bin | null = null, turns: string[] = []
  const fix = (t: Bin, whole: () => Bin | null): Bin => {
    const b = tilt(t)
    if (Math.abs(b) < 2) return t
    const kid = b > 0 ? t.l! : t.r!, kb = tilt(kid), kind = b > 0 ? (kb >= 0 ? 'LL' : 'LR') : kb <= 0 ? 'RR' : 'RL', third = kind[1] === 'L' ? kid.l! : kid.r!
    steps.push({ what: `${kind} at ${t.k}`, tree: copy(whole()), mark: [t.k, kid.k, third.k], turn: kind }); turns.push(`${kind} at ${t.k}`)
    if (kind === 'LR') t.l = left(kid); if (kind === 'RL') t.r = right(kid)
    return b > 0 ? right(t) : left(t)
  }
  // The tree is mended from the bottom up, along the way that was taken down.
  const along = (k: string, f: (t: Bin | null) => Bin | null) => {
    const path: Bin[] = []; root = f(root)
    for (let t: Bin | null = root; t; t = t.k === k ? null : less(k, t.k) ? t.l : t.r) path.push(t)
    return path
  }
  const mend = (path: Bin[]) => { for (let i = path.length - 1; i >= 0; i--) { const t = path[i], up = path[i - 1], now = fix(t, () => root); if (now !== t) { if (up) { if (up.l === t) up.l = now; else up.r = now } else root = now } } }
  for (const k of keys) { turns = []; mend(along(k, t => insert(t, k))); steps.push({ what: turns.length ? `${k}: ${turns.join(', ')}` : k, tree: copy(root), mark: [k] }) }
  for (const k of out) {
    turns = []
    // After taking one out, every node from there up may have lost its balance.
    root = remove(root, k, next)
    const all = (t: Bin | null): Bin | null => { if (!t) return null; t.l = all(t.l); t.r = all(t.r); return fix(t, () => root) }
    root = all(root); steps.push({ what: `without ${k}${turns.length ? `: ${turns.join(', ')}` : ''}`, tree: copy(root), mark: [] })
  }
  return steps
}
/** How many orders of putting the keys in give this very tree. */
export function ways(t: Bin | null): bigint { let n = 1n; for (let i = 2n; i <= BigInt(count(t)); i++) n *= i; const go = (x: Bin | null) => { if (x) { n /= 1n; go(x.l); go(x.r) } }; go(t); let d = 1n; const mul = (x: Bin | null) => { if (x) { d *= BigInt(count(x)); mul(x.l); mul(x.r) } }; mul(t); return n / d }
export function fromOrders(mid: string[], other: string[], kind: 'pre' | 'post' | 'level'): Bin | null {
  if (mid.length !== other.length || new Set(mid).size !== mid.length || other.some(x => !mid.includes(x))) throw new Oops('Both lists need the same nodes, each of them once.')
  const go = (m: string[], o: string[]): Bin | null => {
    if (!m.length) return null
    const k = kind === 'post' ? o[o.length - 1] : o[0], i = m.indexOf(k)
    if (i < 0) throw new Oops('No tree has these two orders.')
    const L = m.slice(0, i), R = m.slice(i + 1), rest = o.filter(x => x !== k)
    if (kind === 'level') return { k, l: go(L, rest.filter(x => L.includes(x))), r: go(R, rest.filter(x => R.includes(x))) }
    const a = rest.slice(0, i), b = rest.slice(i)
    if (a.some(x => !L.includes(x))) throw new Oops('No tree has these two orders.')
    return { k, l: go(L, a), r: go(R, b) }
  }
  return go(mid, other)
}

/* ---------- heaps ---------- */

export interface Heap { a: number[]; steps: { what: string; a: number[] }[]; swaps: number; tests: number }
/** A heap, built from the bottom up or key by key, and then without its root so many times. */
export function heap(list: number[], max: boolean, how: 'build' | 'insert', out = 0): Heap {
  let swaps = 0, tests = 0
  const over = (x: number, y: number) => { tests++; return max ? x > y : x < y }, steps: Heap['steps'] = []
  let a = how === 'build' ? [...list] : []
  const swap = (i: number, j: number) => { swaps++; [a[i], a[j]] = [a[j], a[i]] }
  const down = (i: number) => { for (;;) { let b = i; const l = 2 * i + 1, r = l + 1; if (l < a.length && over(a[l], a[b])) b = l; if (r < a.length && over(a[r], a[b])) b = r; if (b === i) return; swap(i, b); i = b } }
  if (how === 'build') { steps.push({ what: 'As given', a: [...a] }); for (let i = (a.length >> 1) - 1; i >= 0; i--) { down(i); steps.push({ what: `Heapify at ${i + 1}`, a: [...a] }) } }
  else for (const x of list) { a.push(x); let i = a.length - 1; while (i && over(a[i], a[(i - 1) >> 1])) { swap(i, (i - 1) >> 1); i = (i - 1) >> 1 } steps.push({ what: `Insert ${x}`, a: [...a] }) }
  for (let k = 0; k < out && a.length; k++) { const top = a[0], last = a.pop()!; if (a.length) { a[0] = last; down(0) } steps.push({ what: `Take out ${top}`, a: [...a] }) }
  return { a, steps, swaps, tests }
}

/* ---------- B-trees ---------- */

export interface Page { keys: string[]; kids: Page[] }
export interface BRule { /** Most children of an inner node. */ p: number; plus: boolean; /** Most keys in a leaf of a B+ tree. */ leaf: number; /** When a node splits unevenly, the left part gets more. */ big: boolean }
export function bInsert(root: Page, k: string, o: BRule): { root: Page; splits: number } {
  let splits = 0
  const go = (n: Page): { up: string; right: Page } | null => {
    let i = n.keys.findIndex(x => less(k, x)); if (i < 0) i = n.keys.length
    if (n.keys.includes(k) && !(o.plus && n.kids.length)) return null
    if (n.kids.length) { const s = go(n.kids[i]); if (!s) return null; n.keys.splice(i, 0, s.up); n.kids.splice(i + 1, 0, s.right) } else n.keys.splice(i, 0, k)
    const is = !n.kids.length, most = is && o.plus ? o.leaf : o.p - 1
    if (n.keys.length <= most) return null
    splits++
    const all = n.keys.length
    // A leaf of a B+ tree keeps every key, so the one that goes up is a copy. Elsewhere the middle key itself moves up.
    if (is && o.plus) { const m = o.big ? Math.ceil(all / 2) : Math.floor(all / 2), r: Page = { keys: n.keys.slice(m), kids: [] }; n.keys = n.keys.slice(0, m); return { up: r.keys[0], right: r } }
    const m = o.big ? Math.ceil((all - 1) / 2) : Math.floor((all - 1) / 2), up = n.keys[m], r: Page = { keys: n.keys.slice(m + 1), kids: n.kids.slice(m + 1) }
    n.keys = n.keys.slice(0, m); n.kids = n.kids.slice(0, m + 1); return { up, right: r }
  }
  const s = go(root)
  return { root: s ? { keys: [s.up], kids: [root, s.right] } : root, splits }
}
export const bCopy = (n: Page): Page => ({ keys: [...n.keys], kids: n.kids.map(bCopy) })
export const bHigh = (n: Page): number => (n.kids.length ? 1 + bHigh(n.kids[0]) : 1)
export const bNodes = (n: Page): number => 1 + n.kids.reduce((a, k) => a + bNodes(k), 0)

/* ---------- Huffman ---------- */

export interface Huff { s: string; w: number; kids?: [Huff, Huff] }
export function huffman(list: { s: string; w: number }[]): { root: Huff; codes: Map<string, string> } {
  // The two lightest are joined each time. Among equals, the one that has been there longest goes first.
  const q: (Huff & { n: number })[] = list.map((x, n) => ({ ...x, n }))
  let n = q.length
  while (q.length > 1) { q.sort((a, b) => a.w - b.w || a.n - b.n); const [a, b] = q.splice(0, 2); q.push({ s: '', w: Math.round((a.w + b.w) * 1e9) / 1e9, kids: [a, b], n: n++ }) }
  const codes = new Map<string, string>(), go = (h: Huff, c: string) => { if (h.kids) { go(h.kids[0], `${c}0`); go(h.kids[1], `${c}1`) } else codes.set(h.s, c || '0') }
  go(q[0], ''); return { root: q[0], codes }
}

/* ---------- expressions ---------- */

const RANK: Record<string, number> = { '=': 0, '|': 1, '&': 2, '<': 3, '>': 3, '+': 4, '-': 4, '*': 5, '/': 5, '%': 5, '^': 6, '$': 6 }
export const isOp = (t: string) => t in RANK
export const toksOf = (s: string) => { const t = s.replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/↑|\*\*/g, '^').match(/\d+(?:\.\d+)?|[A-Za-z]\w*|[-+*/%^$()=<>|&]/g) ?? []; if (t.join('') !== s.replace(/\s+/g, '').replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/↑|\*\*/g, '^')) throw new Oops('Something in the expression can’t be read.'); return t }
const rightward = (o: string) => o === '^' || o === '$' || o === '='
/** From infix to postfix with a stack, as done by hand. */
export function toPostfix(toks: string[]): { out: string[]; rows: { sym: string; stack: string; out: string }[] } {
  const st: string[] = [], out: string[] = [], rows: { sym: string; stack: string; out: string }[] = []
  for (const t of toks) {
    if (t === '(') st.push(t)
    else if (t === ')') { while (st.length && st[st.length - 1] !== '(') out.push(st.pop()!); if (!st.length) throw new Oops('There is a bracket too many.'); st.pop() } else if (isOp(t)) { while (st.length && st[st.length - 1] !== '(' && (RANK[st[st.length - 1]] > RANK[t] || (RANK[st[st.length - 1]] === RANK[t] && !rightward(t)))) out.push(st.pop()!); st.push(t) } else out.push(t)
    rows.push({ sym: t, stack: st.join(' '), out: out.join(' ') })
  }
  while (st.length) { const t = st.pop()!; if (t === '(') throw new Oops('A bracket is still open.'); out.push(t) }
  rows.push({ sym: 'end', stack: '', out: out.join(' ') })
  return { out, rows }
}
export function fromPostfix(out: string[]): Bin { const s: Bin[] = []; for (const t of out) { if (isOp(t)) { const r = s.pop(), l = s.pop(); if (!l || !r) throw new Oops('An operator there has too little to work on.'); s.push({ k: t, l, r }) } else s.push({ k: t, l: null, r: null }) } if (s.length !== 1) throw new Oops('An operator is missing somewhere.'); return s[0] }
export const fromPrefix = (toks: string[]): Bin => { const rest = [...toks], go = (): Bin => { const t = rest.shift(); if (t === undefined) throw new Oops('The expression isn’t finished yet.'); return isOp(t) ? { k: t, l: go(), r: go() } : { k: t, l: null, r: null } }, t = go(); if (rest.length) throw new Oops('There is more than one expression there.'); return t }
export const work = (o: string, a: number, b: number) => (o === '+' ? a + b : o === '-' ? a - b : o === '*' ? a * b : o === '/' ? a / b : o === '%' ? a % b : o === '^' || o === '$' ? a ** b : NaN)
export function worth(t: Bin): number | null { if (!t.l || !t.r) return /^\d/.test(t.k) ? Number(t.k) : null; const a = worth(t.l), b = worth(t.r); return a === null || b === null ? null : work(t.k, a, b) }

/* ---------- hashing ---------- */

export interface Hashed { slots: (string | null)[]; chains: string[][]; tries: Map<string, number[]>; failed: string[] }
export function hash(keys: number[], m: number, how: 'linear' | 'quad' | 'double' | 'chain', h: (k: number) => number, h2: (k: number) => number): Hashed {
  const slots: (string | null)[] = upTo(m).map(() => null), chains: string[][] = upTo(m).map(() => []), tries = new Map<string, number[]>(), failed: string[] = []
  for (const k of keys) {
    const s = String(k), at: number[] = [], home = ((h(k) % m) + m) % m
    if (how === 'chain') { chains[home].push(s); tries.set(s, [home]); continue }
    let done = false
    for (let i = 0; i < m * 2 && !done; i++) { const p = (home + (how === 'linear' ? i : how === 'quad' ? i * i : i * h2(k))) % m; at.push(p); if (slots[p] === null) { slots[p] = s; done = true } }
    if (!done) failed.push(s)
    tries.set(s, done ? at : [])
  }
  return { slots, chains, tries, failed }
}
