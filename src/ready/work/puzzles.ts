// Seats, families, statements and paths, as reasoning questions have them.
import { Oops } from '../scene'
import { add, div, mul, num, q, sub, type Q } from './matrix'
import { upTo } from '../read'

/* ---------- seats ---------- */

const NTH: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, immediate: 1, immediately: 1, one: 1, two: 2, three: 3, four: 4 }, count = (s: string | undefined) => (s ? NTH[s.toLowerCase()] ?? (parseInt(s, 10) || 0) : 0)
type Test = (at: number[]) => boolean
/** Every way to seat people that agrees with what is said. Left is seen from where they sit. */
export function seats(names: string[], rules: string[], round: boolean, inward: boolean): { ways: number[][]; all: number } {
  const n = names.length; if (n < 2) throw new Oops('Type at least two names.'); if (n > 9) throw new Oops('Up to nine can be seated.'); const id = (s: string) => { const i = names.findIndex(x => x.toLowerCase() === s.toLowerCase()); if (i < 0) throw new Oops(`${s} isn’t one of the names.`); return i }, W = names.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|')
  /** How many places x sits to the left of y. */
  const left = (x: number, y: number) => (round ? (((inward ? x - y : y - x) % n) + n) % n : inward ? y - x : x - y), near = (x: number, y: number) => (round ? [1, n - 1].includes((((x - y) % n) + n) % n) : Math.abs(x - y) === 1)
  const tests = rules.map((r0): Test => {
    const r = r0.trim().replace(/\bis\b|\bsits?\b|\bsitting\b|\bseated\b|\bthe\b/gi, ' ').replace(/\s+/g, ' ').trim(), no = /\bnot\b|\bnever\b|n't\b/i.test(r), s = r.replace(/\bnot\b|\bnever\b|\bdoes\b|\w*n't\b/gi, ' ').replace(/\s+/g, ' ').trim(), flip = (t: Test): Test => (no ? a => !t(a) : t); let m = s.match(new RegExp(`^(${W}) (?:next to|beside|adjacent to|(?:an? )?(?:immediate )?neighbou?r of) (${W})$`, 'i')); if (m) { const [a, b] = [id(m[1]), id(m[2])]; return flip(t => near(t[a], t[b])) }
    m = s.match(new RegExp(`^(${W}) and (${W}) (?:next to|beside|adjacent)(?: each other)?$`, 'i')) ?? s.match(new RegExp(`^(${W}) and (${W}) (?:together|neighbou?rs)$`, 'i')); if (m) { const [a, b] = [id(m[1]), id(m[2])]; return flip(t => near(t[a], t[b])) }
    m = s.match(new RegExp(`^(${W}) (?:opposite|faces|facing)(?: to)? (${W})$`, 'i')); if (m) { const [a, b] = [id(m[1]), id(m[2])]; if (!round || n % 2) throw new Oops('Nobody sits opposite in this arrangement.'); return flip(t => (((t[a] - t[b]) % n) + n) % n === n / 2) }
    m = s.match(new RegExp(`^(${W}) (?:(?:exactly )?(\\w+)(?: places?| seats?)? )?(?:to |on )?(left|right)(?: side)?(?: of)? (${W})$`, 'i')) ?? s.match(new RegExp(`^(${W}) (?:(\\w+) )?(?:to |on )?(?:his |her )?(left|right) of (${W})$`, 'i')); if (m) { const [a, b, k, L] = [id(m[1]), id(m[4]), count(m[2]), /left/i.test(m[3])]; if (!k && round) throw new Oops('Round a table, say how many places to the left, as in A 2 left of B.'); return flip(t => { const x = L ? left(t[a], t[b]) : left(t[b], t[a]); return k ? x === k : x > 0 }) }
    m = s.match(new RegExp(`^(${W}) (?:immediately |exactly |right )?between (${W}) and (${W})$`, 'i')); if (m) { const [a, b, c] = [id(m[1]), id(m[2]), id(m[3])]; return flip(t => near(t[a], t[b]) && near(t[a], t[c])) } m = s.match(new RegExp(`^(?:exactly |there are |only )?(\\w+)(?: persons?| people| seats?)? (?:sits? )?between (${W}) and (${W})$`, 'i')); if (m) { const [k, a, b] = [/^no/i.test(m[1]) ? 0 : count(m[1]), id(m[2]), id(m[3])]; return flip(t => { const x = Math.abs(t[a] - t[b]) - 1; return x === k || (round && n - 2 - x === k) }) }
    m = s.match(new RegExp(`^(${W}) (?:at|on|in) (?:an? |one |either )?(?:extreme )?(?:ends?|corner)$`, 'i')); if (m) { const a = id(m[1]); return flip(t => t[a] === 0 || t[a] === n - 1) } m = s.match(new RegExp(`^(${W}) (?:at|on|in) (?:extreme )?(left|right) end$`, 'i')); if (m) { const a = id(m[1]), L = /left/i.test(m[2]) === inward; return flip(t => t[a] === (L ? 0 : n - 1)) } m = s.match(new RegExp(`^(${W}) (?:at|in|on) (?:middle|centre|center)$`, 'i')); if (m) { const a = id(m[1]); return flip(t => 2 * t[a] === n - 1) }
    m = s.match(new RegExp(`^(${W}) (?:(?:at|in|on) )?(?:seat |place |position )?(\\w+)(?: from (left|right)(?: end)?)?$`, 'i')); if (m && count(m[2])) { const a = id(m[1]), k = count(m[2]), R = /right/i.test(m[3] ?? ''); return flip(t => t[a] === (R === inward ? n - k : k - 1)) }
    throw new Oops(`“${r0.trim()}” isn’t clear. Write A next to B, A 2 left of B, A opposite B, 2 between A and B, or A at end.`)
  })
  const ways: number[][] = [], at = new Array<number>(n).fill(-1), used = new Array<boolean>(n).fill(false); let all = 0; const go = (i: number) => { if (i === n) { if (tests.every(t => t(at))) { all++; if (ways.length < 400) ways.push([...at]) } return } for (let p = 0; p < n; p++) { if (used[p] || (round && !i && p)) continue; used[p] = true; at[i] = p; go(i + 1); used[p] = false } }; go(0); return { ways, all }
}

/* ---------- statements ---------- */

export interface Claim { a: number; b: number; kind: 'all' | 'no' | 'some' | 'somenot'; s: string }
/** All cats are dogs, some dogs are not birds, and so on. */
export function claims(list: string[], terms: string[]): Claim[] {
  const base = (s: string) => s.trim().toLowerCase().replace(/^(?:an?|the)\s+/, '').replace(/s$/, ''), id = (s: string) => { const i = terms.findIndex(t => base(t) === base(s)); return i < 0 ? terms.push(s.trim().replace(/^(?:an?|the)\s+/i, '')) - 1 : i }
  return list.map(l => { const s = l.trim().replace(/[.,]$/, ''), be = '(?:is|are|were|was)'; let m = s.match(new RegExp(`^some\\s+(.+?)\\s+${be}\\s+not\\s+(.+)$`, 'i')); if (m) return { a: id(m[1]), b: id(m[2]), kind: 'somenot', s }; m = s.match(new RegExp(`^(?:at least )?(?:some|a few|few|many|most)(?: of the)?\\s+(.+?)\\s+${be}\\s+(.+)$`, 'i')); if (m) return { a: id(m[1]), b: id(m[2]), kind: 'some', s }; m = s.match(new RegExp(`^no\\s+(.+?)\\s+${be}\\s+(.+)$`, 'i')); if (m) return { a: id(m[1]), b: id(m[2]), kind: 'no', s }; m = s.match(new RegExp(`^only\\s+(.+?)\\s+${be}\\s+(.+)$`, 'i')); if (m) return { a: id(m[2]), b: id(m[1]), kind: 'all', s }; m = s.match(new RegExp(`^(?:all|every|each|any)\\s+(.+?)\\s+${be}\\s+(.+)$`, 'i')); if (m) return { a: id(m[1]), b: id(m[2]), kind: 'all', s }; throw new Oops(`“${s}” isn’t clear. Write All A are B, No A are B, Some A are B, or Some A are not B.`) })
}
/** Which regions have to be empty, which places need someone in them, and what follows from that. */
export function follows(n: number, given: Claim[], filled: boolean) {
  const R = upTo(2 ** n), of = (c: Claim) => R.filter(r => (r >> c.a & 1) === 1 && ((r >> c.b & 1) === 1) === (c.kind === 'no' || c.kind === 'some')), gone = new Set(given.filter(c => c.kind === 'all' || c.kind === 'no').flatMap(of)), live = (l: number[]) => l.filter(r => !gone.has(r)), some = [...given.filter(c => c.kind === 'some' || c.kind === 'somenot').map(of), ...(filled ? upTo(n).map(i => R.filter(r => r >> i & 1)) : [])].map(live), odd = some.some(s => !s.length)
  return { gone, some, odd, judge: (c: Claim): 'follows' | 'can’t be' | 'may or may not be' => { const z = of(c); if (c.kind === 'some' || c.kind === 'somenot') return some.some(s => s.every(r => z.includes(r))) ? 'follows' : live(z).length ? 'may or may not be' : 'can’t be'; return z.every(r => gone.has(r)) ? 'follows' : some.some(s => s.every(r => z.includes(r))) ? 'can’t be' : 'may or may not be' } }
}

/* ---------- families ---------- */

export interface Person { s: string; male: boolean | null; up: number[]; with: number[]; kids: number[] }
/** “Ram + Sita: Lava, Kusha” gives a couple and its children; (m) and (f) say who is a man and who a woman. */
export function familyIn(src: string): Person[] {
  const P: Person[] = [], id = (s0: string) => { const m = s0.trim().match(/^(.+?)\s*(?:\(\s*(m|f|male|female|man|woman|[+-])\s*\))?$/i); if (!m) throw new Oops('A name is missing.'); let i = P.findIndex(p => p.s.toLowerCase() === m[1].toLowerCase()); if (i < 0) i = P.push({ s: m[1], male: null, up: [], with: [], kids: [] }) - 1; if (m[2]) P[i].male = /^(m|\+)/i.test(m[2]); return i }, link = (a: number, b: number) => { if (!P[a].with.includes(b)) { P[a].with.push(b); P[b].with.push(a) } }, child = (p: number, c: number) => { if (!P[c].up.includes(p)) { P[c].up.push(p); P[p].kids.push(c) } }
  for (const l of src.split(/[\n;]+/).map(x => x.trim()).filter(Boolean)) {
    const w = l.match(/^(.+?)\s+is\s+(?:the\s+)?(father|mother|son|daughter|brother|sister|husband|wife)\s+of\s+(.+)$/i); if (w) { const a = id(w[1]), b = id(w[3]), k = w[2].toLowerCase(); P[a].male = /^(father|son|brother|husband)$/.test(k); if (k === 'father' || k === 'mother') child(a, b); else if (k === 'son' || k === 'daughter') child(b, a); else if (k === 'husband' || k === 'wife') { link(a, b); P[b].male ??= !P[a].male } else { if (!P[a].up.length && !P[b].up.length) { const u = P.push({ s: '', male: null, up: [], with: [], kids: [] }) - 1; child(u, a); child(u, b) } else if (P[a].up.length) P[a].up.forEach(u => child(u, b)); else P[b].up.forEach(u => child(u, a)) } continue }
    const m = l.match(/^(.+?)\s*(?:\+|=|&)\s*(.+?)(?:\s*(?::|->|→)\s*(.+))?$/) ?? null, o = m ? null : l.match(/^(.+?)\s*(?::|->|→)\s*(.+)$/); if (!m && !o) throw new Oops(`“${l}” isn’t clear. Write A + B: C, D, or A is father of B.`); const ps = m ? [id(m[1]), id(m[2])] : [id(o![1])]; if (m) link(ps[0], ps[1]); for (const c of (m ? m[3] ?? '' : o![2]).split(',').map(x => x.trim()).filter(Boolean)) { const k = id(c); ps.forEach(p => child(p, k)) } }
  for (const p of P) if (p.with.length === 1) { const q = P[p.with[0]]; if (p.male === null && q.male !== null) p.male = !q.male; for (const k of p.kids) if (!P[k].up.includes(p.with[0]) && P[k].up.length < 2) { P[k].up.push(p.with[0]); q.kids.push(k) } } if (!P.length) throw new Oops('Type the family, such as A + B: C, D.'); if (P.length > 24) throw new Oops('Up to 24 people fit.'); return P
}
/** What x is to y. */
export function kin(P: Person[], x: number, y: number): string {
  if (x === y) return 'the same person'; const q: { at: number; path: string }[] = [{ at: y, path: '' }], seen = new Set([y]); let path = ''; for (let i = 0; i < q.length && !path; i++) { const { at, path: p } = q[i]; for (const [l, k] of [[P[at].up, 'U'], [P[at].kids, 'D'], [P[at].with, 'S']] as const) for (const z of l) { if (seen.has(z)) continue; seen.add(z); if (z === x) { path = p + k; break } q.push({ at: z, path: p + k }) } } if (!path) return 'not related, as far as this shows'
  const m = P[x].male, g = (a: string, b: string) => (m === null ? `${a} or ${b}` : m ? a : b), great = (n: number, a: string, b: string) => g('great-'.repeat(n) + a, 'great-'.repeat(n) + b), t = path.match(/^(S?)(U*)(D*)(S?)$/); if (!t) return `someone in the family (${[...path].map(c => ({ U: 'parent', D: 'child', S: 'spouse' })[c]).join(' of ')})`; const [, s, U, D, e] = t, u = U.length, k = D.length
  if (path === 'S') return g('husband', 'wife'); if (!s && !e) { if (!k) return u === 1 ? g('father', 'mother') : great(u - 2, 'grandfather', 'grandmother'); if (!u) return k === 1 ? g('son', 'daughter') : great(k - 2, 'grandson', 'granddaughter'); if (u === 1) return k === 1 ? g('brother', 'sister') : k === 2 ? g('nephew', 'niece') : great(k - 3, 'grandnephew', 'grandniece'); if (k === 1) return u === 2 ? g('uncle', 'aunt') : great(u - 3, 'granduncle', 'grandaunt'); return u === k ? (u === 2 ? 'cousin' : `${['second', 'third', 'fourth'][u - 3] ?? 'distant'} cousin`) : 'cousin, a generation apart' }
  if (s && !e) { if (!k && u === 1) return g('father-in-law', 'mother-in-law'); if (u === 1 && k === 1) return g('brother-in-law', 'sister-in-law'); if (!u && k === 1) return g('son', 'daughter'); if (!u) return great(k - 2, 'grandson', 'granddaughter'); if (u === 1 && k === 2) return g('nephew', 'niece'); return `${g('his or her', 'his or her').slice(0, 0)}spouse’s ${u === 2 && k === 1 ? g('uncle', 'aunt') : 'relative'}` } if (e && !s) { if (!u && k === 1) return g('son-in-law', 'daughter-in-law'); if (u === 1 && k === 1) return g('brother-in-law', 'sister-in-law'); if (u === 2 && k === 1) return g('uncle', 'aunt'); if (u === 1 && !k) return g('father', 'mother'); if (!k) return great(u - 2, 'grandfather', 'grandmother'); if (u === 1 && k === 2) return g('niece’s husband', 'nephew’s wife') } return 'related through marriage'
}

/* ---------- paths ---------- */

/** Shortest ways to each crossing, going only right and up, round what is blocked. */
export function ways(cols: number, rows: number, blocked: (x: number, y: number) => boolean): bigint[][] { const W = upTo(rows + 1).map(() => upTo(cols + 1).map(() => 0n)); for (const y of upTo(rows + 1)) for (const x of upTo(cols + 1)) W[y][x] = blocked(x, y) ? 0n : !x && !y ? 1n : (x ? W[y][x - 1] : 0n) + (y ? W[y - 1][x] : 0n); return W }

/* ---------- nets and folds ---------- */

const NETS = ['.1..,2345,.6..', '1...,2345,6...', '1...,2345,.6..', '1...,2345,..6.', '1...,2345,...6', '.1..,2345,..6.', '12..,.345,.6..', '12..,.345,..6.', '12..,.345,...6', '12..,.34.,..56', '123..,..456']
export const netOf = (k: number): { at: [number, number][] } => { const at: [number, number][] = []; NETS[k - 1].split(',').forEach((r, y) => [...r].forEach((c, x) => { if (c !== '.') at[+c - 1] = [x, y] })); return { at } }
/** Rolls a cube over the net. Gives for each square which side of the cube it becomes. */
export function fold(at: [number, number][]): number[] { const side = new Array<number>(6).fill(-1), go = (i: number, c: number[]) => { side[i] = c[0]; const [x, y] = at[i], [b, t, n, s, e, w] = c; for (const [dx, dy, r] of [[1, 0, [e, w, n, s, t, b]], [-1, 0, [w, e, n, s, b, t]], [0, -1, [n, s, t, b, e, w]], [0, 1, [s, n, b, t, e, w]]] as [number, number, number[]][]) { const j = at.findIndex(p => p[0] === x + dx && p[1] === y + dy); if (j >= 0 && side[j] < 0) go(j, r) } }; go(0, [0, 1, 2, 3, 4, 5]); return side }
export const opposite = (i: number) => i ^ 1

/* ---------- letters written as others ---------- */

const place = (c: string) => c.toUpperCase().charCodeAt(0) - 64, letter = (n: number) => String.fromCharCode(65 + (((n - 1) % 26) + 26) % 26)
export interface Cipher { s: string; /** Only as many letters as the example had can be written with it. */ most?: number; as(w: string): string }
/** The simplest rule that turns one word into the other. */
export function cipher(word: string, code: string): Cipher | null {
  if (word.length !== code.length || !word.length) return null
  const near = (n: number) => { const m = ((n % 26) + 26) % 26; return m > 13 ? m - 26 : m }, far = (n: number) => (n > 0 ? `${n} further on` : n < 0 ? `${-n} back` : 'as it is'), step = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')
  const tries = (w: string, first: string, turn: (x: string) => string, plainly: boolean): Cipher | null => {
    const p = [...w].map(place), q = [...code].map(place), s = p.map((x, i) => near(q[i] - x)), write = (f: (x: number, i: number) => number) => (x: string) => [...turn(x)].map((c, i) => letter(f(place(c), i))).join('')
    if (plainly && s.every(x => x === s[0])) return { s: `${first}${first ? 'then ' : ''}every letter ${far(s[0])}`, as: write(x => x + s[0]) }
    if (plainly && p.every((x, i) => q[i] === 27 - x)) return { s: `${first}${first ? 'then ' : ''}mirrored: A for Z, B for Y`, as: write(x => 27 - x) }
    if (plainly) return null
    if (s.length > 2 && s.every((x, i) => x === s[i % 2])) return { s: `${first}by turns ${step(s[0])} and ${step(s[1])}`, as: write((x, i) => x + s[i % 2]) }
    const g = near(s[1] - s[0]); if (s.length > 2 && s.every((x, i) => near(s[0] + g * i - x) === 0)) return { s: `${first}${step(s[0])}, ${step(s[1])}, ${step(s[2])} and so on`, as: write((x, i) => x + s[0] + g * i) }
    return null
  }
  const same = (x: string) => x, back = (x: string) => [...x].reverse().join('')
  // One and the same step for all of them comes first, written forwards or backwards. Only then steps that change.
  for (const plainly of [true, false]) { const r = tries(word, '', same, plainly) ?? tries(back(word), 'written backwards, ', back, plainly); if (r) return r }
  if ([...word].sort().join() === [...code].sort().join() && new Set(word).size === word.length) { const at = [...code].map(c => word.indexOf(c)); return { s: `the same letters in another order: ${at.map(i => i + 1).join(' ')}`, most: word.length, as: x => at.map(i => x[i]).join('') } }
  const s2 = [...word].map((c, i) => near(place(code[i]) - place(c))); return { s: `letter by letter: ${s2.map(step).join(', ')}`, most: word.length, as: x => [...x].map((c, i) => letter(place(c) + s2[i])).join('') }
}

/* ---------- work and pipes ---------- */

export interface Shift { who: number[]; /** Null: until it is done. */ days: Q | null }
/** How long it takes until all of it is done, each doing so much in a day. Null if it never is. */
export function finished(rate: Q[], plan: Shift[]): { t: Q; steps: { who: number[]; t: Q; done: Q }[] } | null {
  let left = q(1), t = q(0); const steps: { who: number[]; t: Q; done: Q }[] = []
  for (const s of plan) {
    const r = s.who.reduce((a, i) => add(a, rate[i]), q(0)), need = r.n > 0n ? div(left, r) : null
    if (need && (s.days === null || num(sub(need, s.days)) <= 1e-12)) { t = add(t, need); steps.push({ who: s.who, t: need, done: left }); return { t, steps } }
    if (s.days === null) return null
    const d = mul(r, s.days); left = sub(left, d); t = add(t, s.days); steps.push({ who: s.who, t: s.days, done: d })
  }
  return null
}
/** By turns, a day each, one after another. */
export function turns(rate: Q[]): { t: Q; days: number; last: number } | null {
  const round = rate.reduce((a, r) => add(a, r), q(0)); if (round.n <= 0n && !rate.some(r => num(r) >= 1)) return null
  let left = q(1)
  for (let i = 0; i < 100000; i++) { const r = rate[i % rate.length]; if (r.n > 0n && num(sub(left, r)) <= 1e-12) return { t: add(q(i), div(left, r)), days: i + 1, last: i % rate.length }; left = sub(left, r) }
  return null
}
