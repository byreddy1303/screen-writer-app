// Small C programs that fork, and processes that share variables: every way they can go is tried.
import { Oops } from '../scene'
import { upTo } from '../read'
import { tokens } from './code'

type To = { s: string; i?: Node }
type Node = { o: 'n'; v: number } | { o: 't'; s: string } | { o: 'v'; to: To } | { o: 'b'; s: string; a: Node; b: Node } | { o: 'u'; s: string; a: Node } | { o: '='; to: To; a: Node } | { o: '+'; to: To; by: number; post: boolean } | { o: 'f'; s: string; a: Node[] }
type St = { o: 'e'; e: Node } | { o: 'if'; c: Node; a: St[]; b: St[] } | { o: 'while'; c: Node; a: St[]; n?: Node; first?: boolean } | { o: 'cs' } | { o: 'stop' } | { o: 'break' } | { o: 'next' }
const LEVEL: Record<string, number> = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 }
/** Reads C, or something close to it. Lines needn't end in a semicolon. */
export function code(src: string): St[] {
  const text = src.replace(/≠/g, '!=').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/\b(?:critical[ _]section|CS|C\.S\.)\b\s*(?:\(\s*\))?/gi, ' __cs ').replace(/\b(\w+)\.(wait|signal|P|V|down|up|acquire|release)\s*\(\s*\)/g, '$2($1)').split('\n').map(l => { const t = l.replace(/\/\/.*$/, '').trim(); return !t || /[;{},(&|=+*/-]$/.test(t) || /^(else\s+)?(if|while|for)\b.*\)$/.test(t) || /^(else|do)$/.test(t) || /^#/.test(t) ? t : `${t};` }).join('\n')
  const t = tokens(text).filter(x => x.s !== '…'), odd = t.find(x => x.kind === 'wrong'); if (odd) throw new Oops(`${odd.s} can’t be read.`); let i = 0
  const is = (s: string) => t[i]?.s === s, take = (s: string) => { if (!is(s)) throw new Oops(t[i] ? `${s} is missing before ${t[i].s}.` : `${s} is missing at the end.`); i++ }, TYPE = /^(int|long|char|short|unsigned|signed|pid_t|boolean|bool|shared|semaphore|static|void|float|double|var|const)$/
  const atom = (): Node => {
    const x = t[i++]; if (!x) throw new Oops('The code isn’t finished yet.'); if (x.s === '(') { if (TYPE.test(t[i]?.s ?? '') && t[i + 1]?.s === ')') { i += 2; return atom() } const e = full(); take(')'); return e } if (x.s === '!' || x.s === '-' || x.s === '~') return { o: 'u', s: x.s, a: atom() }; if (x.s === '&' || x.s === '*' || x.s === '+') return atom(); if (x.s === '++' || x.s === '--') { const to = place(t[i++].s); return { o: '+', to, by: x.s === '++' ? 1 : -1, post: false } } if (x.kind === 'string') return { o: 't', s: x.s.slice(1, -1) }; if (x.kind === 'constant') return x.s[0] === "'" ? { o: 't', s: x.s.slice(1, -1) } : { o: 'n', v: Number(x.s.replace(/[uUlLfF]+$/, '')) }; if (/^(true|TRUE)$/.test(x.s)) return { o: 'n', v: 1 }; if (/^(false|FALSE|NULL)$/.test(x.s)) return { o: 'n', v: 0 }
    if (x.kind !== 'name') throw new Oops(`${x.s} is in the wrong place.`); if (is('(')) { i++; const a: Node[] = []; while (!is(')')) { a.push(full()); if (is(',')) i++ } i++; return { o: 'f', s: x.s, a } }
    const to = place(x.s); if (is('++') || is('--')) return { o: '+', to, by: t[i++].s === '++' ? 1 : -1, post: true }; return { o: 'v', to }
  }
  const place = (s: string): To => { if (!is('[')) return { s }; i++; const e = full(); take(']'); return { s, i: e } }, bin = (least: number): Node => { let a = atom(); for (;;) { const o = t[i]?.s, l = LEVEL[o]; if (!l || l < least) return a; i++; a = { o: 'b', s: o, a, b: bin(l + 1) } } }
  const full = (): Node => { const a = bin(1), o = t[i]?.s; if (o === '=' || (/^[-+*/%&|^]=$/.test(o ?? '') && a.o === 'v')) { if (a.o !== 'v') throw new Oops('Only a variable can be given a value.'); i++; const b = full(); return { o: '=', to: a.to, a: o === '=' ? b : { o: 'b', s: o![0], a, b } } } if (o === '?') { i++; const b = full(); take(':'); const c = full(); return { o: 'f', s: '?', a: [a, b, c] } } return a }
  const body = (): St[] => { if (is('{')) { i++; const l: St[] = []; while (!is('}')) { if (!t[i]) throw new Oops('A } is missing at the end.'); l.push(...one()) } i++; return l } return one() }
  const one = (): St[] => {
    const s = t[i]?.s; if (s === ';') { i++; return [] } if (s === '{') return body(); if (s === '__cs') { i++; if (is(';')) i++; return [{ o: 'cs' }] }
    if (s === 'if') { i++; take('('); const c = full(); take(')'); const a = body(); let b: St[] = []; if (is('else')) { i++; b = body() } return [{ o: 'if', c, a, b }] }
    if (s === 'while') { i++; take('('); const c = full(); take(')'); return [{ o: 'while', c, a: is('do') ? (i++, body()) : body() }] } if (s === 'do') { i++; const a = body(); if (is('while')) { i++; take('('); const c = full(); take(')'); if (is(';')) i++; return [{ o: 'while', c, a, first: true }] } return a }
    if (s === 'for') { i++; take('('); while (TYPE.test(t[i]?.s ?? '')) i++; const a: Node[] = []; while (!is(';')) { a.push(full()); if (is(',')) i++ } i++; const c: Node = is(';') ? { o: 'n', v: 1 } : full(); take(';'); const n = is(')') ? undefined : full(); take(')'); return [...a.map((e): St => ({ o: 'e', e })), { o: 'while', c, a: body(), n }] }
    if (s === 'break') { i++; if (is(';')) i++; return [{ o: 'break' }] } if (s === 'continue') { i++; if (is(';')) i++; return [{ o: 'next' }] } if (s === 'return') { i++; if (!is(';')) full(); if (is(';')) i++; return [{ o: 'stop' }] }
    if (TYPE.test(s ?? '')) { while (TYPE.test(t[i]?.s ?? '')) i++; const l: St[] = []; for (;;) { while (is('*')) i++; const n = t[i++]; if (!n) throw new Oops('The code isn’t finished yet.'); if (is('(')) { while (t[i] && !is(')')) i++; i++; return body() } const to = place(n.s); if (is('=')) { i++; l.push({ o: 'e', e: { o: '=', to, a: full() } }) } if (is(',')) { i++; continue } if (is(';')) i++; return l } }
    if (/^print$/i.test(s ?? '') && t[i + 1]?.s !== '(') { i++; const a: Node[] = []; while (t[i] && !is(';') && !is('}')) { a.push(full()); if (is(',')) i++ } if (is(';')) i++; return [{ o: 'e', e: { o: 'f', s: 'print', a } }] }
    const e = full(); if (is(';')) i++; else if (t[i] && !is('}')) throw new Oops(`; is missing before ${t[i].s}.`); if (e.o === 'f' && /^(exit|_exit|abort)$/.test(e.s)) return [{ o: 'stop' }]; return [{ o: 'e', e }]
  }
  const out: St[] = []; while (i < t.length) out.push(...one()); return out
}
const sums = (o: string, x: number, y: number): number => { switch (o) { case '+': return x + y; case '-': return x - y; case '*': return x * y; case '/': return y ? Math.trunc(x / y) : 0; case '%': return y ? x % y : 0; case '==': return +(x === y); case '!=': return +(x !== y); case '<': return +(x < y); case '>': return +(x > y); case '<=': return +(x <= y); case '>=': return +(x >= y); case '&&': return +(!!x && !!y); case '||': return +(!!x || !!y); case '&': return x & y; case '|': return x | y; case '^': return x ^ y; case '<<': return x << y; default: return x >> y } }
const shown = (f: string, v: (number | string)[]) => { let k = 0; return f.replace(/%[-\d.]*l*([a-z%])/g, (_, c: string) => (c === '%' ? '%' : String(v[k++] ?? '?'))).replace(/\\n/g, '\n').replace(/\\t/g, ' ').replace(/\\(.)/g, '$1') }

/* ---------- fork ---------- */

export interface Proc { name: string; up: number; /** Which fork made it, counted from 1 within its parent. */ kids: number[]; said: string[]; depth: number }
/** Every process there is in the end. The first is the one that was started. Each fork gives 0 to the child. */
export function forks(src: string, most = 80): Proc[] {
  const prog = code(src), all: Proc[] = [{ name: 'P', up: -1, kids: [], said: [], depth: 0 }], queue: { me: number; past: number[] }[] = [{ me: 0, past: [] }]
  class Stop extends Error {} class Break extends Error {} class Next extends Error {}
  while (queue.length) {
    const { me, past } = queue.shift()!, env = new Map<string, number | string>(); let k = 0, steps = 0
    const name = (to: To) => (to.i ? `${to.s}[${val(to.i)}]` : to.s), num = (n: Node) => Number(val(n)) || 0, val = (n: Node): number | string => {
      if (++steps > 20000) throw new Oops('This never comes to an end.')
      switch (n.o) {
        case 'n': return n.v; case 't': return n.s; case 'v': return env.get(name(n.to)) ?? 0; case 'u': { const x = num(n.a); return n.s === '!' ? +!x : n.s === '-' ? -x : ~x } case '=': { const v = val(n.a); env.set(name(n.to), v); return v } case '+': { const x = Number(env.get(name(n.to)) ?? 0); env.set(name(n.to), x + n.by); return n.post ? x : x + n.by }
        case 'b': { const a = num(n.a); if (n.s === '&&') return a ? +!!num(n.b) : 0; if (n.s === '||') return a ? 1 : +!!num(n.b); return sums(n.s, a, num(n.b)) }
        case 'f': {
          if (n.s === '?') return num(n.a[0]) ? val(n.a[1]) : val(n.a[2])
          if (/^v?fork$/.test(n.s)) { if (k < past.length) return past[k++]; const kid = all.push({ name: '', up: me, kids: [], said: [], depth: all[me].depth + 1 }) - 1; if (all.length > most) throw new Oops(`This makes more than ${most} processes.`); all[me].kids.push(kid); queue.push({ me: kid, past: [...past, 0] }); past.push(1); k++; return 1 }
          if (/^(printf|print|puts|cout)$/.test(n.s)) { const a = n.a.map(val), s = n.a[0]?.o === 't' ? shown(String(a[0]), a.slice(1)) : a.join(' '); if (k >= past.length || !past.length) all[me].said.push(...s.split('\n').filter(x => x.trim())); return 1 }
          n.a.forEach(val); return /^getp?pid$/.test(n.s) ? me + 1 : 0 } } }
    const go = (l: St[]) => { for (const s of l) { if (s.o === 'e') val(s.e); else if (s.o === 'if') go(num(s.c) ? s.a : s.b); else if (s.o === 'while') { for (let f = !!s.first; f || num(s.c); f = false) { try { go(s.a) } catch (e) { if (e instanceof Break) break; if (!(e instanceof Next)) throw e } if (s.n) val(s.n); if (++steps > 20000) throw new Oops('This never comes to an end.') } } else if (s.o === 'stop') throw new Stop(); else if (s.o === 'break') throw new Break(); else if (s.o === 'next') throw new Next() } }
    // What it says before the fork that made it is its parent's, not its own.
    const n0 = past.length, said = all[me].said; void n0; void said; try { go(prog) } catch (e) { if (!(e instanceof Stop)) throw e }
  }
  let c = 0; const label = (i: number) => { for (const j of all[i].kids) { all[j].name = `C_{${++c}}`; label(j) } }; label(0); return all
}

/* ---------- side by side ---------- */

type Op = { o: 'C'; v: number | string } | { o: 'L' | 'S'; s: string; i?: boolean } | { o: 'B' | 'U'; s: string } | { o: 'J' | 'Z'; to: number } | { o: 'POP' | 'DUP' | 'I' | 'O' | 'E' | 'BOOL' } | { o: 'W' | 'V' | 'T'; s: string } | { o: 'P'; n: number } | { o: 'CAS' | 'FAA'; s: string } | { o: '|' }
export interface Way { finals: string[]; stuck: string[]; said: string[]; never: boolean; states: number; both: string | null; blocks: string[]; starve: string[]; cs: boolean; sems: string[]; cut: boolean }
export interface Side { name: string; src: string }
/** Processes as written: “P1: …” begins one, and goes on until the next. */
export function sides(src: string): Side[] {
  const out: Side[] = []; for (const l of src.split('\n')) { const m = l.match(/^\s*(?:process\s+)?([A-Za-z]\w*)\s*:\s*(.*)$/i); if (m && !/^(L\d*|default)$/.test(m[1])) out.push({ name: m[1], src: m[2] }); else if (out.length) out[out.length - 1].src += `\n${l}`; else if (l.trim()) throw new Oops('Begin each process with its name, as in P1: x = x + 1.') }
  if (!out.length) throw new Oops('Type the processes, as in P1: x = x + 1.'); if (out.length > 4) throw new Oops('Up to four processes can be tried.'); return out
}
export function together(list: Side[], init: string, o: { again?: boolean; whole?: boolean; /** A semaphore never goes above 1. */ binary?: boolean } = {}): Way {
  const start = new Map<string, number>(); for (const p of init.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean)) { const m = p.match(/^([A-Za-z_]\w*(?:\[\w+\])?)\s*:?=\s*(-?\d+|true|false)$/i); if (!m) throw new Oops(`“${p}” isn’t clear. Write what is shared as in x = 0, S = 1.`); start.set(m[1], /^true$/i.test(m[2]) ? 1 : /^false$/i.test(m[2]) ? 0 : +m[2]) }
  const sems = new Set<string>(), bases = new Set([...start.keys()].map(k => k.replace(/\[.*$/, ''))), open = (s: string) => bases.has(s), cs = { any: false }
  const compile = (l: St[]): Op[] => {
    const P: Op[] = [], put = (x: Op) => P.push(x) - 1, at = (k: number) => { (P[k] as { to: number }).to = P.length }, loops: { br: number[]; nx: number[] }[] = [], nameOf = (n: Node): string => { if (n.o !== 'v') throw new Oops('A semaphore or a lock has to be named.'); if (n.to.i) { if (n.to.i.o !== 'n') throw new Oops('Write out the number in the brackets here.'); return `${n.to.s}[${n.to.i.v}]` } return n.to.s }
    const val = (n: Node): void => {
      if (n.o === 'n') put({ o: 'C', v: n.v }); else if (n.o === 't') put({ o: 'C', v: n.s }); else if (n.o === 'v') { if (n.to.i) val(n.to.i); put({ o: 'L', s: n.to.s, ...(n.to.i && { i: true }) }) } else if (n.o === 'u') { val(n.a); put({ o: 'U', s: n.s }) }
      else if (n.o === 'b') { if (n.s === '&&' || n.s === '||') { val(n.a); put({ o: 'BOOL' }); put({ o: 'DUP' }); if (n.s === '||') put({ o: 'U', s: '!' }); const z = put({ o: 'Z', to: 0 }); put({ o: 'POP' }); val(n.b); put({ o: 'BOOL' }); at(z) } else { val(n.a); val(n.b); put({ o: 'B', s: n.s }) } }
      else if (n.o === '=') { val(n.a); if (n.to.i) val(n.to.i); put({ o: 'S', s: n.to.s, ...(n.to.i && { i: true }) }) } else if (n.o === '+') { if (n.to.i) val(n.to.i); put({ o: 'L', s: n.to.s, ...(n.to.i && { i: true }) }); put({ o: 'C', v: n.by }); put({ o: 'B', s: '+' }); if (n.to.i) val(n.to.i); put({ o: 'S', s: n.to.s, ...(n.to.i && { i: true }) }); if (n.post) { put({ o: 'C', v: n.by }); put({ o: 'B', s: '-' }) } }
      else {
        const f = n.s.toLowerCase().replace(/_/g, '')
        if (/^(wait|p|down|acquire|semwait|lock|pthreadmutexlock)$/.test(f) && n.a.length === 1) { const s = nameOf(n.a[0]); sems.add(s); if (!start.has(s)) start.set(s, 1); bases.add(s.replace(/\[.*$/, '')); put({ o: 'W', s }); put({ o: 'C', v: 0 }) } else if (/^(signal|v|up|release|sempost|post|unlock|pthreadmutexunlock)$/.test(f) && n.a.length === 1) { const s = nameOf(n.a[0]); sems.add(s); if (!start.has(s)) start.set(s, 1); bases.add(s.replace(/\[.*$/, '')); put({ o: 'V', s }); put({ o: 'C', v: 0 }) }
        else if (/^(testandset|tas|testset)$/.test(f)) put({ o: 'T', s: nameOf(n.a[0]) }); else if (/^(compareandswap|cas)$/.test(f)) { val(n.a[1]); val(n.a[2]); put({ o: 'CAS', s: nameOf(n.a[0]) }) } else if (/^fetchandadd$/.test(f)) { val(n.a[1]); put({ o: 'FAA', s: nameOf(n.a[0]) }) }
        else if (/^(printf|print|puts)$/.test(f)) { n.a.forEach(val); put({ o: 'P', n: n.a.length }); put({ o: 'C', v: 0 }) } else if (n.s === '?') { val(n.a[0]); const z = put({ o: 'Z', to: 0 }); val(n.a[1]); const j = put({ o: 'J', to: 0 }); at(z); val(n.a[2]); at(j) } else put({ o: 'C', v: 0 })
      }
    }
    const go = (l2: St[]) => { for (const s of l2) { put({ o: '|' }); if (s.o === 'e') { val(s.e); put({ o: 'POP' }) } else if (s.o === 'cs') { cs.any = true; put({ o: 'I' }); put({ o: '|' }); put({ o: 'O' }) } else if (s.o === 'stop') put({ o: 'J', to: -1 }); else if (s.o === 'break') loops[loops.length - 1]?.br.push(put({ o: 'J', to: 0 })); else if (s.o === 'next') loops[loops.length - 1]?.nx.push(put({ o: 'J', to: 0 })); else if (s.o === 'if') { val(s.c); const z = put({ o: 'Z', to: 0 }); go(s.a); const j = put({ o: 'J', to: 0 }); at(z); go(s.b); at(j) } else { const L = { br: [] as number[], nx: [] as number[] }; loops.push(L); let skip = -1; if (s.first) skip = put({ o: 'J', to: 0 }); const top = P.length; put({ o: '|' }); val(s.c); const z = put({ o: 'Z', to: 0 }); if (skip >= 0) at(skip); go(s.a); L.nx.forEach(at); if (s.n) { put({ o: '|' }); val(s.n); put({ o: 'POP' }) } put({ o: 'J', to: top }); at(z); L.br.forEach(at); loops.pop() } } }; go(l); put({ o: 'E' }); return P
  }
  const progs = list.map(s => compile(code(s.src))), n = progs.length, names = [...start.keys()]
  interface One { pc: number; st: (number | string)[]; loc: Record<string, number | string>; ph: 0 | 1 | 2 | 3 }
  interface All { sh: Record<string, number>; p: One[]; out: string }
  const key = (a: All) => JSON.stringify([names.map(k => a.sh[k]), Object.keys(a.sh).length, a.p.map(q => [q.pc, q.st, q.loc, q.ph]), a.out])
  const seen = (P: Op[], q: One): boolean => { const x = P[q.pc]; return x.o === 'E' || x.o === 'W' || x.o === 'V' || x.o === 'T' || x.o === 'CAS' || x.o === 'FAA' || x.o === 'P' || x.o === 'I' || x.o === 'O' || ((x.o === 'L' || x.o === 'S') && open(x.s)) }
  const full = (x: { s: string; i?: boolean }, q: One) => (x.i ? `${x.s}[${q.st.pop()}]` : x.s)
  /** One step of one process, which may have to wait. */
  const exec = (P: Op[], q: One, a: All): boolean => {
    const x = P[q.pc], st = q.st, pop = () => Number(st.pop()) || 0; if (x.o === 'E') return false
    if (x.o === 'W' && a.sh[x.s] <= 0) return false; q.pc++
    switch (x.o) {
      case 'C': st.push(x.v); break; case 'L': { const k = full(x, q); st.push(open(x.s) ? a.sh[k] ?? 0 : q.loc[k] ?? 0); break } case 'S': { const k = full(x, q), v = st[st.length - 1]; if (open(x.s)) a.sh[k] = Number(v) || 0; else q.loc[k] = v; break }
      case 'B': { const b = pop(), c = pop(); st.push(sums(x.s, c, b)); break } case 'U': { const b = pop(); st.push(x.s === '!' ? +!b : x.s === '-' ? -b : ~b); break } case 'BOOL': st.push(+!!pop()); break; case 'DUP': st.push(st[st.length - 1]); break; case 'POP': st.pop(); break; case 'J': q.pc = x.to < 0 ? P.length - 1 : x.to; break; case 'Z': if (!pop()) q.pc = x.to; break
      case 'W': a.sh[x.s]--; break; case 'V': a.sh[x.s] = o.binary ? 1 : a.sh[x.s] + 1; break; case 'T': st.push(a.sh[x.s] ?? 0); a.sh[x.s] = 1; break; case 'CAS': { const nw = pop(), old = pop(), was = a.sh[x.s] ?? 0; if (was === old) a.sh[x.s] = nw; st.push(was); break } case 'FAA': { const by = pop(), was = a.sh[x.s] ?? 0; a.sh[x.s] = was + by; st.push(was); break }
      case 'P': { const v = st.splice(st.length - x.n, x.n), s = typeof v[0] === 'string' ? shown(v[0], v.slice(1)).replace(/\n/g, '') : v.join(' '); a.out += s; break } case 'I': q.ph = 2; break; case 'O': q.ph = 3; break; default: break
    } return true
  }
  /** Goes on with what nobody else can notice. */
  const settle = (P: Op[], q: One, a: All) => { for (let g = 0; g < 5000; g++) { if (P[q.pc].o === 'E' && o.again) { q.pc = 0; q.ph = 0; q.st = []; q.loc = {}; if (!P.some((_, i) => seen(P, { ...q, pc: i }) && P[i].o !== 'E')) return; continue } if (seen(P, q)) return; exec(P, q, a) } throw new Oops('One of them goes round without ever doing anything.') }
  const copy = (a: All): All => ({ sh: { ...a.sh }, p: a.p.map(q => ({ ...q, st: [...q.st], loc: { ...q.loc } })), out: a.out })
  const move = (a: All, i: number): { a: All; enter: boolean } | null => {
    const b = copy(a), q = b.p[i], P = progs[i], x = P[q.pc]; if (!exec(P, q, b)) return null; if (q.ph === 0) q.ph = 1; const enter = x.o === 'I'
    if (o.whole && !enter && x.o !== 'O') for (let g = 0; g < 5000; g++) { const y = P[q.pc]; if (y.o === '|' || y.o === 'E' || y.o === 'I') break; if (y.o === 'W' && b.sh[y.s] <= 0) break; exec(P, q, b) }
    settle(P, q, b); return { a: b, enter }
  }
  const first: All = { sh: Object.fromEntries(start), p: progs.map(() => ({ pc: 0, st: [], loc: {}, ph: 0 })), out: '' }; progs.forEach((P, i) => settle(P, first.p[i], first))
  const all: All[] = [first], ids = new Map([[key(first), 0]]), next: { to: number; i: number; enter: boolean }[][] = []; let cut = false, both: string | null = null
  for (let k = 0; k < all.length; k++) {
    const a = all[k]; next[k] = []; const inside = upTo(n).filter(i => a.p[i].ph === 2); if (inside.length > 1 && !both) both = inside.map(i => list[i].name).join(' and '); if (a.out.length > 14) { cut = true; continue }
    for (const i of upTo(n)) { const m = move(a, i); if (!m) continue; const kk = key(m.a); let j = ids.get(kk); if (j === undefined) { if (all.length > 60000) throw new Oops('There are too many ways to try them all.'); j = all.push(m.a) - 1; ids.set(kk, j) } next[k].push({ to: j, i, enter: m.enter }) }
  }
  const over = (a: All) => a.p.every((q, i) => progs[i][q.pc].o === 'E'), vars = names.filter(k => !sems.has(k)), say = (a: All) => vars.map(k => `${k} = ${a.sh[k]}`).join(', '), finals = new Set<string>(), stuck = new Set<string>(), said = new Set<string>()
  all.forEach((a, k) => { if (next[k].length || a.out.length > 14) return; if (over(a)) finals.add(say(a)); else stuck.add(a.p.map((q, i) => (progs[i][q.pc].o === 'W' ? `${list[i].name} waits for ${(progs[i][q.pc] as { s: string }).s}` : '')).filter(Boolean).join(', ')); if (a.out) said.add(a.out) })
  // Whether something good can still come from everywhere: a way into the critical section, or an end.
  const back: number[][] = all.map(() => []); next.forEach((l, k) => l.forEach(e => back[e.to].push(k))); const good = new Uint8Array(all.length), q: number[] = []; all.forEach((a, k) => { if (cs.any ? next[k].some(e => e.enter) : over(a) || a.out.length > 14) { good[k] = 1; q.push(k) } }); for (let i = 0; i < q.length; i++) for (const j of back[q[i]]) if (!good[j]) { good[j] = 1; q.push(j) }
  const never = !(o.again && !cs.any) && all.some((_, k) => !good[k]), blocks: string[] = [], starve: string[] = []
  if (cs.any && o.again && n > 1) {
    // Progress: with the others idle outside, one alone has to get in.
    for (const i of upTo(n)) { let bad = false; for (const a of all) { if (bad || a.p.some((p, j) => j !== i && p.ph !== 0) || a.p[i].ph > 1) continue; let now = a; const was = new Set<string>(); for (;;) { const m = move(now, i); if (!m) { bad = true; break } if (m.enter) break; const kk = key(m.a); if (was.has(kk)) { bad = true; break } was.add(kk); now = m.a } } if (bad) blocks.push(list[i].name) }
    // Bounded waiting: no going round in which one keeps trying while another gets in again and again.
    if (!sems.size) for (const i of upTo(n)) if (starves(all.length, k => all[k].p[i].ph === 1, next, i)) starve.push(list[i].name)
  }
  const nums = (s: string) => (s.match(/-?\d+$|-?\d+(?=,)/g) ?? []).map(Number)
  return { finals: [...finals].sort((a, b) => { const x = nums(a), y = nums(b), k = x.findIndex((v, i) => v !== y[i]); return k < 0 ? 0 : x[k] - y[k] }), stuck: [...stuck], said: [...said].sort((a, b) => a.length - b.length || (a < b ? -1 : 1)), never, states: all.length, both, blocks, starve, cs: cs.any, sems: [...sems], cut }
}
/** Whether there is a round within these states in which i takes steps and someone else gets in. */
function starves(n: number, within: (k: number) => boolean, next: { to: number; i: number; enter: boolean }[][], i: number): boolean {
  const idx = new Int32Array(n).fill(-1), low = new Int32Array(n), on = new Uint8Array(n), st: number[] = [], comp = new Int32Array(n).fill(-1); let c = 0, t = 0
  for (let r = 0; r < n; r++) { if (idx[r] >= 0 || !within(r)) continue; const work: [number, number][] = [[r, 0]]; idx[r] = low[r] = t++; st.push(r); on[r] = 1
    while (work.length) { const top = work[work.length - 1], [v, k] = top; if (k < next[v].length) { top[1]++; const w = next[v][k].to; if (!within(w)) continue; if (idx[w] < 0) { idx[w] = low[w] = t++; st.push(w); on[w] = 1; work.push([w, 0]) } else if (on[w]) low[v] = Math.min(low[v], idx[w]) } else { work.pop(); if (work.length) { const u = work[work.length - 1][0]; low[u] = Math.min(low[u], low[v]) } if (low[v] === idx[v]) { for (;;) { const w = st.pop()!; on[w] = 0; comp[w] = c; if (w === v) break } c++ } } } }
  const mine = new Uint8Array(c), other = new Uint8Array(c); for (let v = 0; v < n; v++) if (comp[v] >= 0) for (const e of next[v]) if (comp[e.to] === comp[v]) { if (e.i === i) mine[comp[v]] = 1; else if (e.enter) other[comp[v]] = 1 } return mine.some((m, k) => m && other[k])
}
