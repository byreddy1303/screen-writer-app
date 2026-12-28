import { A, type Cell, Draw, Oops, sub, wide, type Tone, type XY } from './scene'
import type { Figure } from './catalogue'
import { at1st, log2, long, neat, need, num, numsOf, pick, power, rowsOf, sized, sizeOf, sum, text, tick, upTo, wordsOf } from './read'

export const bin = (n: number, w: number) => n.toString(2).padStart(w, '0')
/** A bit pattern in two's complement, for a number that may be below zero. */
export const twos = (n: number, w: number) => bin(((n % 2 ** w) + 2 ** w) % 2 ** w, w)
const hexOf = (n: number, w = 4) => n.toString(16).toUpperCase().padStart(w, '0')
const bits01 = ['1', '0']

/* ---------- fields side by side ---------- */

export interface Field { name: string; bits: number | null; hide?: boolean; c?: Tone }
/** Boxes as wide as their bits, more or less, with room under each for how many there are. */
export function fields(d: Draw, x: number, y: number, list: Field[], o: { h?: number; from?: number; id?: string; ends?: boolean; hideNames?: boolean; least?: number } = {}): { w: number; at: XY[] } {
  const { h = 40, id = 'w', least = 46 } = o, all = sum(list.map(f => f.bits ?? 6)), k = Math.min(16, Math.max(7, 520 / all))
  let X = x, from = o.from ?? all
  const at: XY[] = []
  list.forEach((f, i) => {
    const w = Math.ceil(Math.max(least, wide(f.name, 15) + 20, (f.bits ?? 6) * k))
    d.rect(X, y, w, h, { r: 0, fill: f.c ?? (i % 2 ? undefined : 'tint') })
    if (o.hideNames) d.slot(`${id}n${i}`, X, y, w, h, { answer: f.name }); else d.slot(`${id}n${i}`, X, y, w, h, { given: f.name })
    if (o.ends !== false && f.bits) { d.word(String(from - 1), X + 3, y - 8, { size: 11, at: 'start', c: 'faint', ans: f.hide }); if (f.bits > 1) d.word(String(from - f.bits), X + w - 3, y - 8, { size: 11, at: 'end', c: 'faint', ans: f.hide }); from -= f.bits }
    d.slot(`${id}b${i}`, X, y + h + 2, w, 22, { size: 13.5, ...(f.bits !== null && (f.hide ? { answer: String(f.bits) } : { given: String(f.bits) })) })
    at.push([X, X + w]); X += w
  })
  return { w: X - x, at }
}

const format: Figure['draw'] = (v, d) => {
  const total = numsOf(v.s('total'))[0], list = v.s('f').split(/[,\n;]+/).map(x => x.trim()).filter(Boolean).map((s): Field => { const m = s.match(/^(.*?)\s*[: ]\s*(\d+|\?)?(?:\s*bits?)?$/) ?? s.match(/^(.*)$/)!; return { name: (m[1] || s).trim(), bits: m[2] === undefined || m[2] === '?' ? null : +m[2] } })
  if (!list.length) throw new Oops('Type the fields and their bits, such as opcode 6, rs 5.')
  const open = list.filter(f => f.bits === null), known = sum(list.map(f => f.bits ?? 0))
  if (open.length === 1 && total) { if (known > total) throw new Oops(`The fields already take ${known} bits of ${total}.`); open[0].bits = total - known; open[0].hide = true }
  fields(d, 0, 0, list)
  if (list.every(f => f.bits !== null)) {
    d.say('Length', `${sum(list.map(f => f.bits!))} bits`, true, 'len')
    for (const [i, f] of list.entries()) if (/^op|code|funct|reg|^r[sdt]?\d?$|mode|imm|addr|offset|disp/i.test(f.name)) { const n = f.bits!, im = /imm|offset|disp/i.test(f.name); d.say(im ? `${f.name}, signed` : /^op|code|funct|mode/i.test(f.name) ? `${f.name}: codes` : `${f.name}: at most`, im ? `${-(2 ** (n - 1))} to ${2 ** (n - 1) - 1}` : power(2 ** n) === `2^{${n}}` && n > 10 ? `2^{${n}}` : String(2 ** n), true, `f${i}`) }
  }
}
/** Longer instructions leave codes over, and each of those opens a whole address field of new ones. */
const expanding: Figure['draw'] = (v, d) => {
  const n = v.n('n'), a = v.n('a'), kinds = rowsOf(v.s('k').replace(/,/g, '\n')).map(l => { const m = l.match(/^(\d)[\s-]*(?:address(?:es)?|operands?)?\s*[: ]\s*(\d+|\?)$/i); if (!m) throw new Oops(`Write “${l}” as in 2-address: 5, or 0-address: ?`); return { k: +m[1], c: m[2] === '?' ? null : +m[2] } }).sort((x, y) => y.k - x.k)
  if (!kinds.length || kinds[0].k * a > n) throw new Oops(`${kinds[0]?.k ?? 0} addresses of ${a} bits don’t fit into ${n} bits.`)
  const run = (x: number) => { let left = 0, was = kinds[0].k; const out: { k: number; room: number; used: number; left: number }[] = []; for (const [i, q] of kinds.entries()) { const room = i ? left * 2 ** (a * (was - q.k)) : 2 ** (n - q.k * a), used = q.c ?? x; left = room - used; was = q.k; out.push({ k: q.k, room, used, left }) } return out }
  let most = 0
  if (kinds.some(q => q.c === null)) { let hi = 2 ** n; if (run(0).some(r => r.left < 0)) throw new Oops('The others alone already need more codes than there are.'); while (most < hi) { const m = Math.ceil((most + hi) / 2); if (run(m).every(r => r.left >= 0)) most = m; else hi = m - 1 } }
  const rows = run(most)
  if (rows.some(r => r.left < 0)) d.tell('These don’t all fit: some level needs more codes than are left for it.')
  rows.forEach((r, i) => { const y = i * 76, W = 520, u = W / n, op = n - r.k * a; d.rect(0, y, op * u, 34, { r: 0, fill: 'tint' }); d.word(`opcode, ${op}`, (op * u) / 2, y + 17, { size: 14 }); for (const j of upTo(r.k)) { const x = (op + j * a) * u; d.rect(x, y, a * u, 34, { r: 0 }); d.word(`address, ${a}`, x + (a * u) / 2, y + 17, { size: 13 }) } d.word(`${r.k}-address`, W + 14, y + 17, { at: 'start', size: 14, bold: true }) })
  const t = d.table({ x: 0, y: rows.length * 76 - 16, id: 't', head: ['Kind', 'Codes there are', 'Used', 'Left over'], w: 92, cells: rows.map((r, i) => [`${r.k}-address`, A(r.room), kinds[i].c === null ? A(r.used) : String(r.used), A(r.left)]) }); void t
}

/* ---------- caches ---------- */

const split: Figure['draw'] = (v, d) => {
  const mem = v.s('mem'), M = /^\d+\s*bits?$/i.test(mem) ? 2 ** parseInt(mem) : sizeOf(mem, 'the memory'), C = sizeOf(v.s('c'), 'the cache'), B = sizeOf(v.s('b'), 'a block'), am = log2(M), bm = log2(B), lm = log2(C / B)
  if (am === null || bm === null || lm === null) throw new Oops('The sizes have to be powers of two.')
  if (C > M || lm < 0) throw new Oops('A block has to fit into the cache, and the cache into the memory.')
  const way = v.s('way') === 'full' ? 2 ** lm : +v.s('way'), wm = log2(way)!, set = lm - wm
  if (set < 0) throw new Oops(`There are only ${2 ** lm} lines, fewer than ${way} ways.`)
  const tag = am - set - bm, list: Field[] = [{ name: 'Tag', bits: tag, hide: true }, ...(set || way < 2 ** lm ? [{ name: way === 1 ? 'Line' : 'Set', bits: set, hide: true }] : []), { name: 'Offset in block', bits: bm, hide: true }]
  const f = fields(d, 0, 0, list, { least: 92 }); d.path([[0, 78], [0, 84], [f.w, 84], [f.w, 78]], { c: 'faint', w: 1.2 }); d.word(`Address: ${am} bits`, f.w / 2, 98, { ans: true, c: 'answer' })
  const more = v.n('more'), lines = 2 ** lm
  d.say('Blocks in memory', power(M / B), true, 'blocks'); d.say('Lines in the cache', power(lines), true, 'lines'); d.say('Sets', power(2 ** set), true, 'sets')
  d.say(`Tags${more ? ` with ${more} more bit${more > 1 ? 's' : ''} a line` : ''}`, `${power(lines)} × ${tag + more} bits = ${sized((lines * (tag + more)) / 8)}`, true, 'dir')
  d.say('Comparators', `${way} of ${tag} bits`, true, 'cmp')
}
const access: Figure['draw'] = (v, d) => {
  const lines = v.n('lines'), way = Math.min(lines, v.s('way') === 'full' ? lines : +v.s('way')), sets = lines / way, b = Math.max(1, v.n('b')), seq = need(v.s('seq'), 'the addresses, one after another', 1, 24).map(x => { if (!Number.isInteger(x) || x < 0) throw new Oops('Addresses are whole numbers from 0 up.'); return x }), lru = v.s('pol') === 'lru'
  if (!Number.isInteger(sets)) throw new Oops(`${lines} lines can’t be shared out into sets of ${way}.`)
  const has: number[][] = upTo(sets).map(() => []), seen = new Set<number>(), kinds = { first: 0, other: 0 }
  let hits = 0
  const rows = seq.map((a): Cell[] => {
    const block = Math.floor(a / b), s = block % sets, l = has[s], i = l.indexOf(block), hit = i >= 0
    if (hit) { hits++; if (lru) { l.splice(i, 1); l.push(block) } } else { if (seen.has(block)) kinds.other++; else kinds.first++; if (l.length === way) l.shift(); l.push(block) }
    seen.add(block)
    return [String(a), ...(b > 1 ? [A(block)] : []), ...(sets > 1 ? [A(s)] : []), A(Math.floor(block / sets)), { answer: hit ? 'hit' : 'miss', cycle: ['hit', 'miss'], fill: hit ? 'good' : undefined, ans: true }, A(l.join(', '))]
  })
  d.table({ head: [b > 1 ? 'Address' : 'Block', ...(b > 1 ? ['Block'] : []), ...(sets > 1 ? [way > 1 ? 'Set' : 'Line'] : []), 'Tag', 'Hit or miss', way === 1 ? 'Block now in it' : `In that set, ${lru ? 'least recent' : 'oldest'} first`], w: 56, h: 28, cells: rows })
  d.say('Hits', hits, true, 'hits'); d.say('Misses', seq.length - hits, true, 'misses'); d.say('Hit ratio', neat(hits / seq.length, 3), true, 'ratio'); d.say('Misses on a first visit', kinds.first, true, 'cold')
}
const levelsOf: Figure['draw'] = (v, d) => {
  const names = v.s('names').split(',').map(x => x.trim()).filter(Boolean), n = names.length, t = numsOf(v.s('t')), h = numsOf(v.s('h')).map(x => (x > 1 ? x / 100 : x)), W = 420, H = 46
  if (n < 2 || n > 7) throw new Oops('Between two and seven levels fit.')
  names.forEach((s, i) => { const a = 70 + ((W - 90) * i) / n, b = 70 + ((W - 90) * (i + 1)) / n, y = i * H; d.path([[W / 2 - a / 2, y], [W / 2 + a / 2, y], [W / 2 + b / 2, y + H], [W / 2 - b / 2, y + H]], { shut: true, fill: i % 2 ? undefined : 'tint' }); d.word(s, W / 2, y + H / 2, { bold: true, size: 14 }); d.slot(`t${i}`, W + 10, y + 8, 74, 30, { ...(t[i] !== undefined && { given: neat(t[i]) }), line: true }); d.slot(`h${i}`, W + 94, y + 8, 74, 30, { ...(i < n - 1 || h[i] !== undefined ? h[i] !== undefined && { given: neat(h[i], 4) } : t.length ? { given: '1' } : {}), line: true }) })
  d.word('Time', W + 47, -10, { size: 13, bold: true }); d.word('Hit rate', W + 131, -10, { size: 13, bold: true }); d.arrow([10, n * H], [10, 4], { c: 'faint' }); d.word('faster, smaller, dearer', -2, (n * H) / 2, { size: 12.5, turn: -90, c: 'rule' })
  if (t.length >= 2 && h.length >= Math.min(t.length, n) - 1) {
    const k = Math.min(n, t.length); let after = 0, once = 0, miss = 1
    for (const i of upTo(k)) { const p = i === k - 1 ? 1 : h[i]; after += miss * t[i]; once += miss * p * t[i]; miss *= 1 - p }
    d.say('Average time, one level after another', neat(after, 3), true, 'after'); d.say('Average time, all asked at once', neat(once, 3), true, 'once')
  }
}

/* ---------- pipelines ---------- */

export interface Ins { s: string; dest?: string; from: string[]; load: boolean; time: number[] }
export interface Pipe { stages: string[]; read: number; forward: boolean; half: boolean }
/** When each instruction enters each stage. One waits in its stage until the next is free and what it needs has been made. */
export function pipe(list: Ins[], p: Pipe): { start: number[][]; end: number[] } {
  const k = p.stages.length, ex = Math.max(p.read + 1, p.stages.findIndex(s => /^(ex|po|alu)/i.test(s))), mem = p.stages.findIndex(s => /^(mem|ma|m$)/i.test(s)), wb = k - 1, start: number[][] = []
  list.forEach((q, i) => {
    const row: number[] = []
    for (const s of upTo(k)) {
      let t = s ? row[s - 1] + q.time[s - 1] : i ? start[i - 1][0] + list[i - 1].time[0] : 0
      // The one before has to have left this stage, which it does when it gets into the next.
      if (i) t = Math.max(t, s < k - 1 ? start[i - 1][s + 1] : start[i - 1][s] + list[i - 1].time[s])
      for (const r of q.from) for (let j = i - 1; j >= 0; j--) if (list[j].dest === r) {
        const w = start[j]
        if (p.forward) { if (s === ex) t = Math.max(t, list[j].load && mem >= 0 ? w[mem] + list[j].time[mem] : w[ex] + list[j].time[ex]) } else if (s === p.read) t = Math.max(t, p.half ? w[wb] + list[j].time[wb] - 1 : w[wb] + list[j].time[wb])
        break
      }
      row.push(t)
    }
    start.push(row)
  })
  return { start, end: start.map((r, i) => r[k - 1] + list[i].time[k - 1]) }
}
const pipeline: Figure['draw'] = (v, d) => {
  const stages = wordsOf(v.s('st')), k = stages.length, slow = [...v.s('slow').matchAll(/([A-Za-z.]+)\s*:?\s*(\d+)/g)].map(m => [m[1].toUpperCase(), +m[2]] as const), lines = rowsOf(v.s('ins'))
  if (k < 2 || k > 8) throw new Oops('Between two and eight stages fit.')
  const read = Math.max(0, stages.findIndex(s => s.toUpperCase() === v.s('read').toUpperCase())) || Math.max(1, stages.findIndex(s => /^of$/i.test(s))), ex = Math.max(read + 1, stages.findIndex(s => /^(ex|po|alu)/i.test(s)))
  const list = (lines.length === 1 && /^\d+$/.test(lines[0]) ? upTo(Math.min(14, +lines[0])).map(i => `I${i + 1}`) : lines).slice(0, 14).map((l, i): Ins => {
    const cyc = l.match(/^([A-Za-z]\w*)\s*:?\s+((?:\d+[\s,]*)+)$/)
    if (cyc && numsOf(cyc[2]).length === k) return { s: cyc[1], from: [], load: false, time: numsOf(cyc[2]) }
    const s = l.replace(/^[A-Za-z]\w*:\s*/, ''), op = s.match(/^[A-Za-z.]+/)?.[0].toUpperCase() ?? '', regs = [...s.slice(op.length).matchAll(/\$?\b([RFX$]\w*\d+)\b/gi)].map(m => m[1].toUpperCase()), none = /^(SW|ST|STORE|S\.D|SD|B|J|CMP)/.test(op) && !/^SUB|^SLT|^SLL|^SRL/.test(op)
    return { s: s || `I${i + 1}`, dest: none ? undefined : regs[0], from: none ? regs : regs.slice(1), load: /^L/.test(op), time: stages.map((_, j) => (j === ex ? slow.find(q => op === q[0])?.[1] ?? 1 : 1)) }
  })
  if (!list.length) throw new Oops('Type the instructions, or how many there are.')
  const { start, end } = pipe(list, { stages, read, forward: v.b('fw'), half: v.b('half') }), all = Math.max(...end), cols = Math.max(all, list.length + k - 1)
  if (cols > 34) throw new Oops('That runs over more cycles than fit here.')
  const side = Math.max(60, ...list.map(q => wide(q.s, 13.5) + 16)), cw = Math.max(cols > 18 ? 27 : 34, ...stages.map(s => wide(s, 12.5) + 9)), h = 27
  d.word('Cycle', side - 10, 12, { at: 'end', size: 12.5, c: 'rule' }); for (const c of upTo(cols)) d.word(String(c + 1), side + (c + 0.5) * cw, 12, { size: 12.5, c: 'rule' })
  list.forEach((q, i) => {
    const y = 24 + i * h; d.word(q.s, side - 10, y + h / 2, { at: 'end', size: 13.5 })
    for (const c of upTo(cols)) {
      const s = stages.findIndex((_, j) => c >= start[i][j] && c < start[i][j] + q.time[j]), on = s >= 0, wait = !on && c > start[i][0] && c < end[i]
      if (on || wait) d.rect(side + c * cw + 1, y + 1, cw - 2, h - 2, { w: 0, r: 2, fill: wait ? 'tint' : `wash${s}`, ans: true })
      d.slot(`p${i}-${c}`, side + c * cw, y, cw, h, { size: 12.5, ...(on ? { answer: stages[s] } : wait ? { answer: '–' } : {}) })
    }
  })
  d.grid(side, 24, upTo(cols).map(() => cw), list.map(() => h))
  const ideal = k + list.length - 1; d.say('Cycles', all, true, 'cycles'); d.say('Cycles lost to waiting', all - ideal, true, 'stalls'); d.say('Cycles per instruction', neat(all / list.length, 3), true, 'cpi')
}
const stageTimes: Figure['draw'] = (v, d) => {
  const t = need(v.s('t'), 'the time each stage takes', 2, 8), reg = numsOf(v.s('reg'))[0] ?? 0, n = v.n('n'), k = t.length, w = 78, gap = 26, clock = Math.max(...t) + reg, one = sum(t), u = v.s('u'), share = (numsOf(v.s('f'))[0] ?? 0) / (v.s('f').includes('%') || (numsOf(v.s('f'))[0] ?? 0) > 1 ? 100 : 1), lost = numsOf(v.s('p'))[0] ?? 0
  t.forEach((x, i) => { const X = i * (w + gap); d.rect(X, 0, w, 54, { fill: x === Math.max(...t) ? 'tint' : undefined }); d.word(`Stage ${i + 1}`, X + w / 2, 18, { size: 13 }); d.word(`${neat(x)} ${u}`, X + w / 2, 37, { bold: true }); d.rect(X + w + gap / 2 - 4, -5, 8, 64, { r: 1, fill: 'hair', w: 1 }); d.line([X + w, 27], [X + w + gap / 2 - 4, 27]); if (i < k - 1) d.arrow([X + w + gap / 2 + 4, 27], [X + w + gap, 27]) })
  if (reg) d.word(`Between stages: a register, ${neat(reg)} ${u}`, 0, 74, { at: 'start', size: 13, c: 'rule' })
  const cpi = 1 + share * lost, T = (k + n - 1 + n * share * lost) * clock
  d.say('One clock cycle', `${neat(clock)} ${u}`, true, 'clock'); d.say('Without a pipeline, one instruction', `${neat(one)} ${u}`, true, 'one'); d.say(`${n} instructions`, `${neat(T)} ${u}`, true, 'time'); d.say('Speed-up for these', neat((n * one) / T, 3), true, 'speed'); d.say('Speed-up for very many', neat(one / (clock * cpi), 3), true, 'limit'); if (lost) d.say('Cycles per instruction', neat(cpi, 3), true, 'cpi')
  d.say('Finished in a second, for very many', u === 'ns' ? `${neat(1000 / (clock * cpi))} million` : u === 'ps' ? `${neat(1000 / (clock * cpi), 3)} billion` : neat(1 / (clock * cpi), 3), true, 'rate')
}

/* ---------- inside the processor ---------- */

const bus: Figure['draw'] = (v, d) => {
  const n = v.n('r'), X = 220, left = ['PC', 'MAR', 'MDR'], box = (s: string, x: number, y: number, w = 78, h = 32, fill?: Tone) => { d.rect(x, y, w, h, { fill }); d.word(s, x + w / 2, y + h / 2, { size: 14, bold: true }) }, both = (x1: number, x2: number, y: number) => d.path([[x1, y], [x2, y]], { head: 'both', w: 1.4 })
  d.rect(X - 6, -14, 12, 408, { r: 2, fill: 'tint' }); d.word('the bus', X, -26, { size: 13 })
  left.forEach((s, i) => { const y = i * 52; box(s, 84, y); if (s === 'MAR') d.arrow([X - 6, y + 16], [162, y + 16], { w: 1.4 }); else both(162, X - 6, y + 16) })
  d.path([[84, 68], [20, 68]], { head: 'end', w: 1.4 }); d.word('address', 14, 68, { at: 'end', size: 12.5 }); d.path([[84, 120], [20, 120]], { head: 'both', w: 1.4 }); d.word('data', 14, 120, { at: 'end', size: 12.5 })
  box('Y', 84, 166); d.arrow([X - 6, 182], [162, 182], { w: 1.4 }); d.path([[70, 222], [152, 222], [140, 242], [82, 242]], { shut: true, fill: 'tint' }); d.word('MUX', 111, 232, { size: 12.5 }); d.arrow([123, 198], [123, 222], { w: 1.4 }); d.word('4', 88, 206, { size: 12.5 }); d.arrow([88, 212], [88, 222], { w: 1.4 })
  d.path([[62, 262], [102, 262], [112, 276], [122, 262], [162, 262], [142, 310], [82, 310]], { shut: true, fill: 'tint' }); d.word('ALU', 112, 294, { bold: true, size: 14 }); d.word('A', 82, 269, { size: 11 }); d.word('B', 142, 269, { size: 11 }); d.path([[111, 242], [82, 252], [82, 262]], { w: 1.4 }); d.arrow([X - 6, 254], [142, 254], { w: 1.4 }); d.line([142, 254], [142, 262], { w: 1.4 })
  d.arrow([112, 310], [112, 340], { w: 1.4 }); box('Z', 84, 340, 56); d.arrow([140, 356], [X - 6, 356], { w: 1.4 })
  box('IR', 286, 0); d.arrow([X + 6, 16], [286, 16], { w: 1.4 }); d.rect(400, -10, 110, 52, { fill: 'tint' }); d.word('Control unit', 455, 16, { size: 13.5, bold: true }); d.arrow([364, 16], [400, 16], { w: 1.4 }); d.arrow([455, 42], [455, 74], { w: 1.4 }); d.word('control signals', 455, 86, { size: 12.5 })
  for (const i of upTo(n)) { const y = 66 + i * 40; box(sub('R', i), 286, y, 78, 30); both(X + 6, 286, y + 15) }
  box('TEMP', 286, 66 + n * 40, 78, 30); both(X + 6, 286, 81 + n * 40)
}
const STEPS: Record<string, [string, string][]> = {
  fetch: [['MAR ← PC, Z ← PC + 4', 'PCout, MARin, Read, Select4, Add, Zin'], ['PC ← Z, wait for memory', 'Zout, PCin, Yin, WMFC'], ['IR ← MDR', 'MDRout, IRin']],
  add: [['MAR ← PC, Z ← PC + 4', 'PCout, MARin, Read, Select4, Add, Zin'], ['PC ← Z, wait for memory', 'Zout, PCin, Yin, WMFC'], ['IR ← MDR', 'MDRout, IRin'], ['MAR ← R3', 'R3out, MARin, Read'], ['Y ← R1, wait for memory', 'R1out, Yin, WMFC'], ['Z ← Y + MDR', 'MDRout, SelectY, Add, Zin'], ['R1 ← Z', 'Zout, R1in, End']],
  branch: [['MAR ← PC, Z ← PC + 4', 'PCout, MARin, Read, Select4, Add, Zin'], ['PC ← Z, Y ← Z, wait for memory', 'Zout, PCin, Yin, WMFC'], ['IR ← MDR', 'MDRout, IRin'], ['Z ← Y + offset', 'Offset field of IRout, SelectY, Add, Zin'], ['PC ← Z', 'Zout, PCin, End']],
}
const steps: Figure['draw'] = (v, d) => {
  const l = STEPS[v.s('what')]
  if (!l) { d.table({ head: ['Step', 'What happens', 'Control signals'], w: [40, 210, 270], cells: upTo(v.n('n')).map(i => [sub('T', i + 1), '', '']) }); return }
  d.table({ head: ['Step', 'What happens', 'Control signals'], w: 40, size: 14, cells: l.map(([a, b], i) => [sub('T', i + 1), { ...(A(a) as object), at: 'start' }, { ...(A(b) as object), at: 'start' }]) })
  d.say('Steps', l.length, true, 'n')
}
const micro: Figure['draw'] = (v, d) => {
  const g = need(v.s('g'), 'how many signals are in each group', 1, 12).map(x => { if (!Number.isInteger(x) || x < 1) throw new Oops('Each group has at least one signal.'); return x }), none = v.b('none') ? 1 : 0, words = sizeOf(v.s('w'), 'the number of microinstructions'), cond = v.n('cond'), flat = sum(g), tight = sum(g.map(x => Math.ceil(Math.log2(x + none)))), addr = Math.ceil(Math.log2(words)), c = cond ? Math.ceil(Math.log2(cond + (v.b('none') ? 0 : 0))) || 1 : 0
  ;[['Horizontal: a bit for each signal', flat, 0], ['Vertical: a code for each group', tight, 108]].forEach(([s, n, y], i) => { d.word(String(s), 0, +y - 24, { at: 'start', size: 14, bold: true }); fields(d, 0, +y, [{ name: 'Control signals', bits: +n, hide: true }, ...(cond ? [{ name: 'Condition', bits: c, hide: true }] : []), { name: 'Next address', bits: addr, hide: true }], { id: `m${i}`, ends: false, least: 110 }); d.says.push({ k: i ? 'Vertical, control memory' : 'Horizontal, control memory', v: `${neat(words)} × ${+n + c + addr} bits = ${sized((words * (+n + c + addr)) / 8)}`, ans: true, id: `s${i}` }) })
  d.say('Bits saved in each word', flat - tight, true, 'saved')
}
const MODES: [string, (m: (a: number) => number | null, e: Record<string, number>) => [number | null | string, number | null, string]][] = [
  ['Immediate', (_m, e) => [e.next - 1, e.field, 'the operand is in the instruction']], ['Direct', (m, e) => [e.field, m(e.field), 'field']], ['Indirect', (m, e) => { const a = m(e.field); return [a, a === null ? null : m(a), 'M[field]'] }], ['Relative to PC', (m, e) => [e.next + e.field, m(e.next + e.field), 'PC + field']], ['Indexed', (m, e) => [e.x + e.field, m(e.x + e.field), 'XR + field']], ['Base register', (m, e) => [e.b + e.field, m(e.b + e.field), 'BR + field']], ['Register', (_m, e) => ['–', e.r, 'the register itself']], ['Register indirect', (m, e) => [e.r, m(e.r), 'R1']], ['Autoincrement', (m, e) => [e.r, m(e.r), 'R1, then add 1']], ['Autodecrement', (m, e) => [e.r - 1, m(e.r - 1), 'subtract 1, then R1']],
]
const modes: Figure['draw'] = (v, d) => {
  const get = (k: string) => numsOf(v.s(k))[0] ?? 0, mem = new Map([...v.s('m').matchAll(/(\d+)\s*[:=]\s*(-?\d+)/g)].map(m => [+m[1], +m[2]] as const)), e = { field: get('f'), next: get('pc'), x: get('x'), b: get('b'), r: get('r') }
  if (!mem.size) throw new Oops('Type what is in memory, such as 500: 800, 800: 300.')
  const a = d.table({ id: 'r', head: ['Register', 'Holds'], w: [92, 60], h: 28, cells: [['PC, next', String(e.next)], ['R1', String(e.r)], ['Index XR', String(e.x)], ['Base BR', String(e.b)], ['Field', String(e.field)]] })
  const b = d.table({ y: a.h + 22, id: 'm', head: ['Address', 'Memory'], w: [92, 60], h: 25, cells: [...mem].sort((x, y) => x[0] - y[0]).map(([k, x]) => [String(k), String(x)]) }); void b
  d.table({ x: a.w + 34, id: 'e', head: ['Addressing mode', 'Effective address', 'Operand'], w: 100, h: 28, cells: MODES.map(([s, f]) => { const [ea, op] = f(x => mem.get(x) ?? null, e); return [{ given: s, at: 'start' }, A(ea ?? 'not given'), A(op ?? 'not given')] }) })
}
const chips: Figure['draw'] = (v, d) => {
  const read = (s: string, what: string) => { const m = s.match(/^(.*?)[x×*]\s*(\d+)\s*(?:bits?)?$/i); if (!m) throw new Oops(`Write ${what} as in 1K x 8.`); return [sizeOf(m[1], what), +m[2]] as const }, [cw, cb] = read(v.s('chip'), 'a chip'), [mw, mb] = read(v.s('mem'), 'the memory'), rows = Math.ceil(mw / cw), cols = Math.ceil(mb / cb), al = v.n('al'), a = log2(cw)
  if (a === null || log2(mw) === null) throw new Oops('The numbers of words have to be powers of two.')
  if (rows * cols > 32 || cols > 8) throw new Oops(`That takes ${rows * cols} chips, more than fit in a drawing.`)
  const w = 76, h = 34, x = 120, pick2 = log2(rows)!
  for (const r of upTo(rows)) { const y = r * (h + 14); for (const c of upTo(cols)) { d.rect(x + c * (w + 12), y, w, h, { fill: 'tint' }); d.word(`${v.s('chip').replace(/\s*[x×*]\s*/i, ' × ')}`, x + c * (w + 12) + w / 2, y + h / 2, { size: 13 }) } if (rows > 1) d.arrow([62, y + h / 2], [x, y + h / 2], { w: 1.3 }) }
  const H = rows * (h + 14) - 14; if (rows > 1) { d.rect(0, 0, 62, H, { ans: false }); d.word(`${pick2} to ${rows}`, 31, H / 2 - 8, { size: 13, ans: true, c: 'answer' }); d.word('decoder', 31, H / 2 + 8, { size: 12.5 }) }
  for (const c of upTo(cols)) d.word(`D${mb - 1 - c * cb}–D${Math.max(0, mb - (c + 1) * cb)}`, x + c * (w + 12) + w / 2, H + 13, { size: 11.5, c: 'rule' })
  const base = parseInt(v.s('base') || '0', 16) || 0, hx = Math.ceil(al / 4)
  d.table({ x: x + cols * (w + 12) + 24, y: -4, id: 'a', head: ['Row', 'From', 'To'], w: [36, 64, 64], h: Math.min(30, h + 14), cells: upTo(Math.min(rows, 16)).map(r => [String(r), A(hexOf(base + r * cw, hx)), A(hexOf(base + (r + 1) * cw - 1, hx))]) })
  d.say('Chips', `${rows} × ${cols} = ${rows * cols}`, true, 'n'); d.say('Address lines to every chip', a, true, 'low'); d.say('Lines that choose a row', pick2, true, 'sel'); d.say('Address lines not used', Math.max(0, al - a - pick2), true, 'free')
}

/* ---------- numbers ---------- */

/** A number in floating point with so many bits for the exponent and the fraction. */
export function float(x: number, e: number, f: number): { sign: number; exp: number; frac: bigint; kind: string } {
  const bias = 2 ** (e - 1) - 1, sign = x < 0 || Object.is(x, -0) ? 1 : 0, a = Math.abs(x), even = (n: number) => { const r = Math.floor(n), g = n - r; return g > 0.5 || (g === 0.5 && r % 2) ? r + 1 : r }
  if (Number.isNaN(x)) return { sign, exp: 2 ** e - 1, frac: 1n << BigInt(f - 1), kind: 'not a number' }
  if (a === 0) return { sign, exp: 0, frac: 0n, kind: 'zero' }
  if (a === Infinity) return { sign, exp: 2 ** e - 1, frac: 0n, kind: 'infinity' }
  let E = Math.floor(Math.log2(a)); if (2 ** E > a) E--; if (2 ** (E + 1) <= a) E++
  if (E < 1 - bias) { const m = even(a / 2 ** (1 - bias - f)); return m >= 2 ** f ? { sign, exp: 1, frac: 0n, kind: 'normal' } : { sign, exp: 0, frac: BigInt(m), kind: m ? 'subnormal' : 'too small, so zero' } }
  let m = even((a / 2 ** E) * 2 ** f); if (m >= 2 ** (f + 1)) { m /= 2; E++ }
  if (E > bias) return { sign, exp: 2 ** e - 1, frac: 0n, kind: 'too large, so infinity' }
  return { sign, exp: E + bias, frac: BigInt(m) - (1n << BigInt(f)), kind: 'normal' }
}
const FORMS: Record<string, [number, number]> = { half: [5, 10], single: [8, 23], double: [11, 52] }
const ieee: Figure['draw'] = (v, d) => {
  const [e, f] = v.s('as') === 'own' ? [v.n('e'), v.n('f')] : FORMS[v.s('as')], n = 1 + e + f, bias = 2 ** (e - 1) - 1, raw = v.s('x').replace(/−/g, '-'), hex = raw.match(/^0x([0-9a-f]+)$/i), bitsIn = raw.match(/^0b([01 ]+)$/i)
  let q: ReturnType<typeof float> | null = null, x: number | null = null
  if (hex || bitsIn) { const s = hex ? BigInt('0x' + hex[1]) : BigInt('0b' + bitsIn![1].replace(/ /g, '')); if (s >> BigInt(n)) throw new Oops(`That is longer than ${n} bits.`); q = { sign: Number(s >> BigInt(n - 1)), exp: Number((s >> BigInt(f)) & ((1n << BigInt(e)) - 1n)), frac: s & ((1n << BigInt(f)) - 1n), kind: '' }; const m = Number(q.frac) / 2 ** f; x = (q.sign ? -1 : 1) * (q.exp === 2 ** e - 1 ? (q.frac ? NaN : Infinity) : q.exp ? (1 + m) * 2 ** (q.exp - bias) : m * 2 ** (1 - bias)) } else if (raw) { const m = raw.match(/^(-?[\d.]+)\s*(?:[x×*]\s*2\s*\^\s*(-?\d+))?$/); x = m ? Number(m[1]) * 2 ** Number(m[2] ?? 0) : numsOf(raw)[0]; if (x === undefined || Number.isNaN(x)) throw new Oops('Type a number, such as -13.625, or bits as in 0xC15A0000.'); q = float(x, e, f) }
  const F = q ? q.frac.toString(2).padStart(f, '0') : '', E = q ? bin(q.exp, e) : '', there = !!(hex || bitsIn), W = Math.max(150, e * 15), WF = Math.min(560, Math.max(210, f * 12.5)), put = (id: string, X: number, w: number, s: string) => d.slot(id, X, 0, w, 40, { size: f > 30 && id === 'F' ? 13 : 15.5, ...(s && (there ? { given: s } : { answer: s })) }), group = (s: string) => s.replace(/(.{4})(?=.)/g, '$1 ')
  d.rect(0, 0, 40, 40, { r: 0, fill: 'tint' }); d.rect(40, 0, W, 40, { r: 0 }); d.rect(40 + W, 0, WF, 40, { r: 0, fill: 'tint' }); put('S', 0, 40, q ? String(q.sign) : ''); put('E', 40, W, E); put('F', 40 + W, WF, group(F))
  ;[['Sign', 20, 1], ['Exponent', 40 + W / 2, e], ['Fraction', 40 + W + WF / 2, f]].forEach(([s, X, b]) => { d.word(String(s), +X, -12, { size: 13, bold: true }); d.word(`${b} bit${+b > 1 ? 's' : ''}`, +X, 53, { size: 12.5, c: 'rule' }) })
  d.say('Bias', bias, true, 'bias')
  if (q && x !== null) {
    const m = Number(q.frac) / 2 ** f, sg = q.sign ? '-' : '+', exact = (q.sign ? -1 : 1) * (q.exp === 2 ** e - 1 ? Infinity : q.exp ? (1 + m) * 2 ** (q.exp - bias) : m * 2 ** (1 - bias))
    if (q.exp && q.exp < 2 ** e - 1) { d.say('Written out', `${sg}1.${F.replace(/0+$/, '') || '0'} × 2^{${q.exp - bias}}`, true, 'norm'); d.say('Exponent stored', `${q.exp - bias} + ${bias} = ${q.exp}`, true, 'exp') } else d.say('It is', q.kind || (q.exp ? (q.frac ? 'not a number' : 'infinity') : q.frac ? 'subnormal' : 'zero'), true, 'kind')
    if (!there) d.say('In hexadecimal', `0x${((BigInt(q.sign) << BigInt(n - 1)) | (BigInt(q.exp) << BigInt(f)) | q.frac).toString(16).toUpperCase().padStart(Math.ceil(n / 4), '0')}`, true, 'hex')
    if (there || (Number.isFinite(exact) && exact !== x)) d.say(there ? 'The number' : 'Rounded to', String(exact), true, 'val')
  } else { d.say('Largest', `(2 - 2^{-${f}}) × 2^{${bias}}`, true, 'max'); d.say('Smallest normal', `2^{${1 - bias}}`, true, 'min') }
}
const word: Figure['draw'] = (v, d) => {
  const n = v.n('n'), as = v.s('as'), raw = v.s('x').replace(/−/g, '-'), pattern = raw.match(/^(?:0b)?([01][01 ]*)$/)?.[1].replace(/ /g, ''), bitsGiven = pattern && (raw.startsWith('0b') || pattern.length === n) ? pattern.padStart(n, '0') : null, neg = 2 ** (n - 1)
  if (bitsGiven && bitsGiven.length > n) throw new Oops(`That is longer than ${n} bits.`)
  const lo = as === 'u' ? 0 : as === 's2' ? -neg : -(neg - 1), hi = as === 'u' ? 2 ** n - 1 : neg - 1, hex = raw.match(/^0x([0-9a-f]+)$/i), x = bitsGiven ? null : hex ? parseInt(hex[1], 16) : numsOf(raw)[0]
  const enc = (y: number) => (as === 'u' || y >= 0 ? bin(y, n) : as === 's2' ? twos(y, n) : as === 's1' ? [...bin(-y, n)].map(b => (b === '1' ? '0' : '1')).join('') : `1${bin(-y, n - 1)}`), val = (b: string) => { const u = parseInt(b, 2), s = b[0] === '1'; return as === 'u' || !s ? u : as === 's2' ? u - 2 ** n : as === 's1' ? -(2 ** n - 1 - u) : -(u - neg) }
  const bad = x !== null && x !== undefined && (x < lo || x > hi || !Number.isInteger(x)), b = bitsGiven ?? (x !== null && x !== undefined && !bad ? enc(x) : null), w = n > 20 ? 24 : 34
  for (const i of upTo(n)) { d.rect(i * w, 0, w, 36, { r: 0, w: 1.2, fill: Math.floor((n - 1 - i) / 4) % 2 ? 'tint' : undefined }); d.slot(`b${i}`, i * w, 0, w, 36, { cycle: bits01, size: 16, ...(b && (bitsGiven ? { given: b[i] } : { answer: b[i] })) }); d.word(i === 0 && as === 's2' ? `-2^{${n - 1}}` : i === 0 && as !== 'u' ? 'sign' : `2^{${n - 1 - i}}`, (i + 0.5) * w, -11, { size: 11.5, c: 'rule' }) }
  d.rect(0, 0, n * w, 36, { r: 2 })
  if (bitsGiven) d.say('The number', val(bitsGiven), true, 'val')
  if (bad) d.tell(`${x} doesn’t fit: ${Number.isInteger(x) ? 'it is outside the range' : 'only whole numbers do'}.`)
  d.say('Range', `${lo} to ${hi}`, true, 'range'); if (b && !hex) d.say('In hexadecimal', `0x${parseInt(b, 2).toString(16).toUpperCase().padStart(Math.ceil(n / 4), '0')}`, true, 'hex'); if (as === 's1' || as === 'sm') d.tell('Zero can be written in two ways here.')
}
/** Multiplying and dividing step by step in registers A and Q. */
export function registers(kind: string, M: number, Q: number, n: number): { rows: [string, string, string, string, string][]; result: string } {
  const mask = 2 ** n - 1, rows: [string, string, string, string, string][] = [], m = M & mask
  let a = 0, q = Q & mask, p = 0, c = 0
  const put = (step: string, done: string, w = n) => rows.push([step, kind === 'mul' ? `${c} ${bin(a, w)}` : bin(a & (2 ** (w) - 1), w), bin(q, n), kind === 'booth' ? String(p) : '', done])
  if (kind === 'booth') {
    put('0', 'start')
    for (const i of upTo(n)) { const t = `${q & 1}${p}`; if (t === '10') { a = (a - m) & mask; put(String(i + 1), 'A ← A - M') } else if (t === '01') { a = (a + m) & mask; put(String(i + 1), 'A ← A + M') } p = q & 1; q = (q >> 1) | ((a & 1) << (n - 1)); a = (a >> 1) | (a & (1 << (n - 1))); put(String(i + 1), 'shift right') }
    const u = a * 2 ** n + q; return { rows, result: String(u >= 2 ** (2 * n - 1) ? u - 2 ** (2 * n) : u) }
  }
  if (kind === 'mul') { put('0', 'start'); for (const i of upTo(n)) { if (q & 1) { const s = a + m; c = s >> n; a = s & mask; put(String(i + 1), 'A ← A + M') } q = (q >> 1) | ((a & 1) << (n - 1)); a = (a >> 1) | (c << (n - 1)); c = 0; put(String(i + 1), 'shift right') } return { rows, result: String(a * 2 ** n + q) } }
  // Division keeps one more bit in A, for its sign.
  const w = n + 1, all = 2 ** w - 1; put('0', 'start', w)
  for (const i of upTo(n)) {
    const s = String(i + 1), was = a >> n; a = ((a << 1) | (q >> (n - 1))) & all; q = (q << 1) & mask; put(s, 'shift left', w)
    if (kind === 'restore') { a = (a - m) & all; put(s, 'A ← A - M', w); if (a >> n) { a = (a + m) & all; put(s, 'below 0: add M back, Q0 = 0', w) } else { q |= 1; put(s, 'Q0 = 1', w) } } else { a = (was ? a + m : a - m) & all; if (!(a >> n)) q |= 1; put(s, `A ← A ${was ? '+' : '-'} M, Q0 = ${a >> n ? 0 : 1}`, w) }
  }
  if (kind === 'non' && a >> n) { a = (a + m) & all; put('end', 'A is below 0: add M', w) }
  return { rows, result: `${q}, remainder ${a}` }
}
const multiply: Figure['draw'] = (v, d) => {
  const kind = v.s('kind'), n = v.n('n'), M = numsOf(v.s('m'))[0] ?? 0, Q = numsOf(v.s('q'))[0] ?? 0, div = kind === 'restore' || kind === 'non', lo = kind === 'booth' ? -(2 ** (n - 1)) : 0, hi = kind === 'booth' ? 2 ** (n - 1) - 1 : 2 ** n - 1
  for (const x of [M, Q]) if (x < lo || x > hi) throw new Oops(`${x} doesn’t fit into ${n} bits here. They run from ${lo} to ${hi}.`)
  if (div && !M) throw new Oops('Dividing by zero can’t be done.')
  const { rows, result } = registers(kind, M, Q, n), t = d.table({ head: ['Step', kind === 'mul' ? 'C  A' : 'A', 'Q', ...(kind === 'booth' ? [sub('Q', -1)] : []), 'What was done'], w: 44, h: 26, size: 14, cells: rows.map((r, i) => (i ? [r[0], A(r[1]), A(r[2]), ...(kind === 'booth' ? [A(r[3])] : []), A(r[4], { at: 'start' })] : [r[0], r[1], r[2], ...(kind === 'booth' ? [r[3]] : []), { given: r[4], at: 'start' }])) })
  rows.forEach((r, i) => { if (i && r[0] !== rows[i - 1][0]) d.line([0, t.cy[i]], [t.w, t.cy[i]], { w: 1.8 }) })
  d.word(`M = ${kind === 'booth' ? twos(M, n) : bin(M, n)}`, 0, -14, { at: 'start', size: 14, bold: true })
  d.say(div ? `${Q} ÷ ${M} =` : `${M} × ${Q} =`, result, true, 'r'); if (kind === 'booth') d.say('Additions and subtractions', rows.filter(r => /←/.test(r[4])).length, true, 'ops')
}
const endian: Figure['draw'] = (v, d) => {
  const h = v.s('x').replace(/^0x/i, ''), at = parseInt(v.s('a').replace(/^0x/i, ''), 16) || 0
  if (!/^[0-9a-f]+$/i.test(h)) throw new Oops('Type the value in hexadecimal, such as 0x12345678.')
  const b = (h.length % 2 ? `0${h}` : h).toUpperCase().match(/../g)!
  if (b.length > 8) throw new Oops('Up to eight bytes fit.')
  ;[['Big-endian: the highest byte first', b], ['Little-endian: the lowest byte first', [...b].reverse()]].forEach(([s, l], k) => { const y = k * 92; d.word(String(s), 0, y - 16, { at: 'start', size: 14, bold: true }); (l as string[]).forEach((x, i) => { d.rect(i * 62, y, 62, 36, { r: 0, fill: i % 2 ? undefined : 'tint' }); d.slot(`e${k}-${i}`, i * 62, y, 62, 36, { answer: x }); d.word((at + i).toString(16).toUpperCase(), i * 62 + 31, y + 48, { size: 12, c: 'rule' }) }) })
}
const lanes: Figure['draw'] = (v, d) => {
  const names = v.s('names').split(',').map(x => x.trim()).filter(Boolean), n = v.n('n'), w = 36, x = Math.max(40, ...names.map(s => wide(s, 14, true))) + 12
  names.forEach((s, i) => { const y = i * 48; d.word(s, x - 12, y + 17, { at: 'end', bold: true, size: 14 }); for (const c of upTo(n)) d.slot(`l${i}-${c}`, x + c * w, y, w, 34); d.grid(x, y, upTo(n).map(() => w), [34]) })
  const y = names.length * 48 - 6; for (const c of upTo(n + 1)) d.word(String(c), x + c * w, y, { size: 12, c: 'rule' })
}

/** Codes that write each digit by itself, and Gray's, in which only one bit changes from one number to the next. */
const digitCodes: Figure['draw'] = (v, d) => {
  const top = v.s('rows') === '16' ? 16 : 10, four = (n: number) => bin(n, 4), grey = (n: number) => n ^ (n >> 1), minus = [0, 7, 6, 5, 4, 11, 10, 9, 8, 15], raw = v.s('x').replace(/\s/g, ''), x = raw ? Number(raw) : null, g = v.s('g').replace(/\s/g, '')
  if (x !== null && (!Number.isInteger(x) || x < 0 || x > 1e9)) throw new Oops('Type a whole number from 0 up.'); if (g && !/^[01]{1,30}$/.test(g)) throw new Oops('A Gray code is made of 0s and 1s.')
  d.table({ head: ['', 'Binary, 8421', 'Excess-3', '2421', '84−2−1', 'Gray'], w: [34, 70, 70, 70, 70, 70], h: 25, size: 14.5, cells: upTo(top).map((i): Cell[] => [{ given: String(i), bold: true }, A(four(i)), ...(i < 10 ? [A(four(i + 3)), A(four(i < 5 ? i : i + 6)), A(four(minus[i]))] : [{ fill: 'tint' } as Cell, { fill: 'tint' } as Cell, { fill: 'tint' } as Cell]), A(four(grey(i)))]) })
  if (x !== null) { const digits = [...String(x)].map(Number), b = x.toString(2); d.say(`${x} in binary`, b, true, 'b'); d.say('in BCD', digits.map(four).join(' '), true, 'bcd'); d.say('in excess-3', digits.map(n => four(n + 3)).join(' '), true, 'xs3'); d.say('in Gray code', (BigInt(x) ^ (BigInt(x) >> 1n)).toString(2).padStart(b.length, '0'), true, 'gray') }
  if (g) { let on = 0; const out = [...g].map(c => String((on ^= +c))).join(''); d.say(`Gray ${g} is`, `${out}, or ${parseInt(out, 2)}`, true, 'back') }
  d.say('Its own complement', 'excess-3, 2421 and 84−2−1: 9 − d has every bit of d turned round', true, 'self')
}

export const ARCH: Figure[] = [
  { id: 'format', name: 'Instruction format', in: 'coa', words: 'opcode register immediate fields bits encoding', answers: true, asks: [text('f', 'Fields', 'opcode 6, rs 5, rt 5, immediate 16', 'A name and its bits, or ? for the one to be found'), text('total', 'Whole length', '', 'Only needed with a ?')], draw: format },
  { id: 'expand', name: 'Expanding opcodes', in: 'coa', words: 'two address one address zero address instructions maximum number', answers: true, asks: [num('n', 'Bits in an instruction', 16, 4, 64), num('a', 'Bits in an address', 6, 1, 24), text('k', 'Instructions', '2-address: 5, 1-address: 32, 0-address: ?', '? stands for as many as possible')], draw: expanding },
  { id: 'cachebits', name: 'Address split for a cache', in: 'coa', words: 'tag index offset set associative direct mapped fully mapping size', answers: true, asks: [text('mem', 'Main memory', '4 GB', 'A size, or the address as in 32 bits'), text('c', 'Cache', '64 KB'), text('b', 'Block', '32 B'), pick('way', 'Mapping', '4', [['1', 'Direct'], ['2', '2-way'], ['4', '4-way'], ['8', '8-way'], ['16', '16-way'], ['full', 'Fully associative']]), num('more', 'More bits in each line', 1, 0, 16)], draw: split },
  { id: 'cache', name: 'Cache hits and misses', in: 'coa', words: 'lru fifo replacement direct mapped set associative reference conflict trace', answers: true, asks: [text('seq', 'Addresses or blocks', '1, 4, 1, 6, 4, 8, 1, 4, 3, 6'), num('b', 'Words in a block', 1, 1, 256), num('lines', 'Lines', 4, 1, 64), pick('way', 'Mapping', '2', [['1', 'Direct'], ['2', '2-way'], ['4', '4-way'], ['8', '8-way'], ['full', 'Fully associative']]), pick('pol', 'Which goes out', 'lru', [['lru', 'Least recently used'], ['fifo', 'First in, first out']])], draw: access },
  { id: 'levels', name: 'Memory hierarchy', in: 'coa', words: 'pyramid average access time amat hit rate registers cache disk effective', answers: true, asks: [text('names', 'Levels', 'Registers, L1 cache, L2 cache, Main memory, Disk'), text('t', 'Access times', '', 'From the top, as in 1, 5, 20, 100'), text('h', 'Hit rates', '', 'From the top, as in 0.6, 0.9, 0.95')], draw: levelsOf },
  { id: 'pipeline', name: 'Pipeline, cycle by cycle', in: 'coa', words: 'space time diagram stall hazard forwarding bypassing raw instruction if id ex mem wb', answers: true, asks: [long('ins', 'Instructions', 'ADD R1, R2, R3\nSUB R4, R1, R5\nLW R6, 0(R4)\nAND R7, R6, R1', 'One to a line, or how many. Or cycles in each stage, as in I1 2 1 1 1.'), text('st', 'Stages', 'IF ID EX MEM WB'), tick('fw', 'Operand forwarding', false), tick('half', 'Written and read in the same cycle', true, v => !v.b('fw')), text('read', 'Operands are read in', 'ID'), text('slow', 'Longer in EX', '', 'As in MUL 3, DIV 6')], draw: pipeline },
  { id: 'stages', name: 'Pipeline speed-up', in: 'coa', words: 'clock cycle time stage delay latch register throughput efficiency branch penalty cpi', answers: true, asks: [text('t', 'Time of each stage', '60, 50, 90, 80'), text('reg', 'Register between stages', '10'), text('u', 'Unit', 'ns'), num('n', 'Instructions', 1000, 1, 1000000), text('f', 'Share that lose cycles', '', 'As in 20%'), text('p', 'Cycles lost each time', '')], draw: stageTimes },
  { id: 'bus', name: 'Processor with a single bus', in: 'coa', words: 'datapath alu registers mar mdr pc ir y z control unit', asks: [num('r', 'Registers', 4, 2, 6)], draw: bus },
  { id: 'steps', name: 'Control steps of an instruction', in: 'coa', words: 'micro-operations fetch cycle hardwired control signals register transfer', answers: true, asks: [pick('what', 'For', 'fetch', [['fetch', 'Fetching'], ['add', 'ADD (R3), R1'], ['branch', 'A branch'], ['own', 'One of your own']]), num('n', 'Steps', 6, 2, 12, v => v.s('what') === 'own')], draw: steps },
  { id: 'micro', name: 'Microinstruction, horizontal and vertical', in: 'coa', words: 'microprogrammed control memory word size encoding groups', answers: true, asks: [text('g', 'Signals in each group', '20, 70, 2, 10, 23', 'Only one in a group is on at a time'), tick('none', 'A code for none of them', false), text('w', 'Microinstructions', '1024'), num('cond', 'Conditions to choose from', 0, 0, 64)], draw: micro },
  { id: 'modes', name: 'Addressing modes', in: 'coa', words: 'effective address immediate direct indirect relative indexed base autoincrement', answers: true, asks: [text('f', 'Address field', '500'), text('pc', 'PC, already moved on', '202'), text('r', 'R1', '400'), text('x', 'Index register', '100'), text('b', 'Base register', '300'), long('m', 'Memory', '399: 450, 400: 700, 500: 800, 600: 900, 702: 325, 800: 300')], draw: modes },
  { id: 'chips', name: 'Memory interfacing', in: 'coa', words: 'chips address decoder ram rom expansion lines range chip select', answers: true, asks: [text('chip', 'One chip', '1K x 8'), text('mem', 'Memory wanted', '4K x 16'), num('al', 'Address lines of the processor', 16, 4, 32), text('base', 'Starts at', '0000', 'In hexadecimal')], draw: chips },
  { id: 'lanes', name: 'Interrupt and DMA timeline', in: 'coa', also: ['blank'], words: 'cycle stealing burst mode io cpu device lanes', asks: [text('names', 'Rows', 'CPU, Bus, Device'), num('n', 'Units of time', 12, 4, 24)], draw: lanes },
  { id: 'word', name: 'Number in bits', in: 'logic', also: ['coa'], words: 'twos complement 2s 1s ones complement sign magnitude unsigned range binary representation', answers: true, asks: [text('x', 'Number', '-37', 'As in -37 or 0x2F, or the bits themselves'), num('n', 'Bits', 8, 2, 32), pick('as', 'Written as', 's2', [['u', 'Unsigned'], ['s2', 'Two’s complement'], ['s1', 'One’s complement'], ['sm', 'Sign and magnitude']])], draw: word },
  { id: 'codes', name: 'Codes for digits', in: 'logic', also: ['coa'], words: 'bcd 8421 excess-3 2421 gray grey code self complementing binary coded decimal conversion', answers: true, asks: [pick('rows', 'Rows', '10', [['10', '0 to 9'], ['16', '0 to 15']]), text('x', 'A number to write in each', '29'), text('g', 'Read this Gray code', '')], draw: digitCodes },
  { id: 'ieee', name: 'Floating point, IEEE 754', in: 'logic', also: ['coa'], words: 'single precision double half mantissa exponent bias normalised', answers: true, asks: [text('x', 'Number', '-13.625', 'As in -13.625 or 1.5 x 2^-130, or its bits as in 0xC15A0000'), pick('as', 'Format', 'single', [['single', 'Single, 32 bits'], ['double', 'Double, 64'], ['half', 'Half, 16'], ['own', 'Another']]), num('e', 'Exponent bits', 7, 2, 11, v => v.s('as') === 'own'), num('f', 'Fraction bits', 8, 1, 52, v => v.s('as') === 'own')], draw: ieee },
  { id: 'booth', name: 'Multiply and divide in registers', in: 'logic', also: ['coa'], words: 'booth algorithm restoring division non-restoring shift add multiplier', answers: true, asks: [pick('kind', 'Method', 'booth', [['booth', 'Booth'], ['mul', 'Shift and add'], ['restore', 'Restoring division'], ['non', 'Non-restoring']]), at1st(text('m', 'M', '7', 'What is multiplied, or divided by'), v => ({ mul: '13', restore: '3', non: '3' })[v.s('kind')]), at1st(text('q', 'Q', '-3', 'What it is multiplied by, or what is divided'), v => ({ mul: '11', restore: '11', non: '11' })[v.s('kind')]), num('n', 'Bits', 4, 3, 8)], draw: multiply },
  { id: 'endian', name: 'Big and little endian', in: 'coa', also: ['ds'], words: 'byte order memory layout', answers: true, asks: [text('x', 'Value', '0x12345678'), text('a', 'Address', '1000', 'In hexadecimal')], draw: endian },
]
