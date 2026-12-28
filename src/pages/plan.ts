/**
 * How the pages of a new PDF are put together. Works only with boxes, so the
 * same plan is what is shown beforehand and what is saved.
 */
export type Where = 'after' | 'beside' | 'below' | 'end' | 'only' | 'none'
export interface Options {
  /** Where notes go. */
  where: Where
  /** As big as the slides are, or on A4. */
  paper: 'same' | 'a4'
  /** On A4: how many to a page, or as many as fit. */
  per: 'fit' | 1 | 2 | 4 | 6
  /** Lines to write on beside or below a slide that has no notes. */
  lines: boolean
  numbers: boolean
  title: boolean
  front: boolean
}
export interface Part { slide: string; w: number; h: number; notes: { key: string; w: number; h: number }[] }
export interface Box { key: string | null; x: number; y: number; w: number; h: number; /** How much of it is here, from 0 at its top to 1 at its foot, where it goes on over several pages. */ part?: Share }
export interface Share { from: number; to: number }
/** Where to part something tall, at or before `to`, on a page that begins with `from`. Both go from 0 at its top to 1 at its foot. `foot` is where the last thing on it ends. */
export interface Cut { (key: string, from: number, to: number): number; foot?(key: string): number }
export interface Leaf { w: number; h: number; boxes: Box[]; /** The slides on it, for its place in the contents. */ slides: string[] }
interface Block { w: number; h: number; boxes: Box[]; slides: string[]; /** Drawn to this scale, as the rest of it is. */ k?: number }

export const A4 = { w: 595.28, h: 841.89 }, GAP = 14, EDGE = 26
/** Not every PDF reader shows a page longer than this. */
export const LONGEST = 14000

/** A slide with its notes as one thing, or as several when they go on pages of their own. */
function blocksOf(p: Part, o: Options): Block[] {
  const one = (key: string, w: number, h: number): Block => ({ w, h, boxes: [{ key, x: 0, y: 0, w, h }], slides: [p.slide] }), slide = one(p.slide, p.w, p.h)
  if (o.where === 'none' || o.where === 'end') return [slide]
  if (o.where === 'only') return p.notes.map(n => one(n.key, n.w, n.h))
  if (o.where === 'after') return [slide, ...p.notes.map(n => one(n.key, n.w, n.h)), ...(o.lines && !p.notes.length ? [{ ...one('', p.w, p.h), boxes: [{ key: null, x: 0, y: 0, w: p.w, h: p.h }] }] : [])]
  // Beside or below, a note slide that has grown far past its slide is made smaller, though never too small to read.
  const across = o.where === 'beside', fit = p.notes.map(n => { const k = Math.max(0.5, Math.min(1, across ? (p.w * 1.35) / n.w : p.w / n.w, across ? 4 : 4)); return { key: n.key as string | null, w: n.w * k, h: n.h * k } })
  if (!fit.length && o.lines) fit.push({ key: null, w: across ? p.w * 0.75 : p.w, h: across ? p.h : p.h * 0.6 })
  const boxes: Box[] = [{ key: p.slide, x: 0, y: 0, w: p.w, h: p.h }]
  let at = across ? 0 : p.h + GAP
  for (const n of fit) { boxes.push({ ...n, x: across ? p.w + GAP : 0, y: at }); at += n.h + GAP }
  return [{ w: Math.max(...boxes.map(b => b.x + b.w)), h: Math.max(...boxes.map(b => b.y + b.h)), boxes, slides: [p.slide] }]
}
const placed = (b: Block, x: number, y: number, k: number): Box[] => b.boxes.map(q => ({ ...q, x: x + q.x * k, y: y + q.y * k, w: q.w * k, h: q.h * k }))

/** Things one under another, over as many pages as they need, each so tall and the first with so much room. What is too tall for any page goes on from one to the next. */
function pour(boxes: Box[], tall: number, first: number, cut: Cut, least: number): Box[][] {
  const pages: Box[][] = [[]]
  let y = 0, room = first
  const next = () => { pages.push([]); y = 0; room = tall }
  for (let b of boxes) {
    // One that is only a little too tall is made a little smaller instead.
    if (b.h > tall && b.h * least < tall) { const f = tall / b.h; b = { ...b, x: b.x + (b.w * (1 - f)) / 2, w: b.w * f, h: tall } }
    let at = pages[pages.length - 1].length ? y + GAP : 0
    if (b.h > room - at + 0.5 && b.h <= tall + 0.5) { next(); at = 0 }
    if (b.h <= room - at + 0.5) { pages[pages.length - 1].push({ ...b, y: at }); y = at + b.h; continue }
    if (room - at < tall * 0.3) { next(); at = 0 }
    // White paper under the last thing on it isn't worth a page of its own.
    const foot = Math.min(1, cut.foot?.(b.key ?? '') ?? 1) - 1e-4
    for (let from = 0; ; ) {
      const most = Math.min(1, from + (room - at) / b.h), last = most >= foot, best = last ? most : cut(b.key ?? '', from, most), to = best > from + 1e-4 ? Math.min(best, most) : most
      pages[pages.length - 1].push({ ...b, y: at, h: (to - from) * b.h, part: { from, to } }); y = at + (to - from) * b.h
      if (last) break
      from = to; next(); at = 0
    }
  }
  return pages.filter(p => p.length)
}
/** Too tall for the room there is, unless it were made much smaller than its width asks for. */
const tooTall = (b: { w: number; h: number }, w: number, h: number, least: number) => h / b.h < least * (w / b.w)
/** Something too tall as several, as wide as it was, each no taller than the room there is. The first can have less than the others. `least` is how small one thing may be made to stay in one piece. */
function divide(b: Block, w: number, h: number, cut: Cut, first = h, least = 0.7): Block[] {
  const tall = (h * b.w) / w, start = (first * b.w) / w, over = (boxes: Box[]): Block => ({ w: b.w, h: Math.max(...boxes.map(q => q.y + q.h)), boxes, slides: b.slides })
  const [head, ...rest] = b.boxes, aside = rest.length > 0 && rest[0].x > 0
  if (!aside) return pour(b.boxes, tall, start, cut, least).map(over)
  // What stands beside a slide goes on in columns, two to a page where there is room for two.
  const cols = pour(rest, tall, start, cut, least), out = [over([head, ...cols[0]])], two = Math.max(...rest.map(q => q.w)) <= head.w + 1
  for (let i = 1; i < cols.length; i += two ? 2 : 1) out.push(over([...cols[i].map(q => ({ ...q, x: two ? 0 : (b.w - q.w) / 2 })), ...(two ? (cols[i + 1] ?? []) : [])]))
  return out
}
/** Slides that have notes beside them, all to one scale, with those that have none in pairs between them. */
function twos(blocks: Block[]): Block[] {
  const wide = Math.max(...blocks.map(b => b.w)), out: Block[] = []
  let lone: Block | null = null
  for (const b of blocks) {
    if (b.boxes.length > 1) { lone = null; out.push({ ...b, w: wide }); continue }
    if (lone && lone.w + GAP + b.w <= wide + 1) { const was = lone; lone = null; out[out.length - 1] = { w: wide, h: Math.max(was.h, b.h), boxes: [...was.boxes, { ...b.boxes[0], x: was.w + GAP }], slides: [...was.slides, ...b.slides] }; continue }
    lone = b; out.push({ ...b, w: wide })
  }
  return out
}
/** The same for one page by itself, drawn to a scale in so much height. Undefined for a page that is whole. */
export const partsOf = (key: string, w: number, h: number, k: number, room: number, cut: Cut, least = 0.6): (Share | undefined)[] =>
  tooTall({ w, h }, w * k, room, least) ? divide({ w, h, boxes: [{ key, x: 0, y: 0, w, h }], slides: [key] }, w * k, room, cut, room, least < 1 ? 0.7 : 1).map(b => b.boxes[0].part) : [undefined]

export function plan(parts: Part[], o: Options, cut: Cut = (_k, _from, to) => to): Leaf[] {
  let blocks = parts.flatMap(p => blocksOf(p, o))
  if (o.where === 'end') blocks.push(...parts.flatMap(p => p.notes.map((n): Block => ({ w: n.w, h: n.h, boxes: [{ key: n.key, x: 0, y: 0, w: n.w, h: n.h }], slides: [p.slide] }))))
  if (!blocks.length) return []
  if (o.paper === 'same') {
    // One to a page, each page just big enough. Anything written round it needs a margin to stand in.
    const top = o.title ? 24 : 0, foot = o.numbers ? 20 : 0, most = LONGEST - top - foot - GAP * 2
    return blocks.flatMap(b => (b.h > most ? divide(b, b.w, most, cut, most, 1) : [b])).map(b => { const m = b.boxes.length > 1 ? GAP : 0; return { w: b.w + m * 2, h: b.h + m * 2 + top + foot, boxes: placed(b, m, m + top, 1), slides: b.slides } })
  }
  const top = o.title ? 24 : 0, foot = o.numbers ? 16 : 0, leaves: Leaf[] = []
  if (o.per === 'fit') {
    // Down the page at full width, each as tall as it comes out, and on to the next page when one doesn't fit.
    // With notes beside them the page is turned, or they would be too small to read, and slides that have none stand two and two.
    const aside = blocks.some(b => b.boxes.length > 1 && b.boxes[1].x > 0), { w: W, h: H } = aside ? { w: A4.h, h: A4.w } : A4, room = { w: W - EDGE * 2, h: H - EDGE * 2 - top - foot }, end = EDGE + top + room.h
    if (aside) blocks = twos(blocks)
    let leaf: Leaf | null = null, y = 0
    const put = (b: Block) => {
      const k = Math.min(room.w / b.w, room.h / b.h), h = b.h * k
      if (!leaf || y + h > end + 0.5) { leaf = { w: W, h: H, boxes: [], slides: [] }; leaves.push(leaf); y = EDGE + top }
      leaf.boxes.push(...placed(b, EDGE + (room.w - b.w * k) / 2, y, k)); leaf.slides = [...new Set([...leaf.slides, ...b.slides])]
      y += h + GAP
    }
    for (const b of blocks) {
      if (!tooTall(b, room.w, room.h, 0.75)) { put(b); continue }
      // It begins on what is left of this page if that is worth it, with the slide it belongs to there as well.
      const left = leaf ? end - y : 0, head = b.boxes.length > 1 ? (b.boxes[0].h * room.w) / b.w : 0
      divide(b, room.w, room.h, cut, left > (aside ? Math.max(head, room.h * 0.45) : room.h * 0.3 + head) ? left : room.h).forEach(put)
    }
    return leaves
  }
  // So many to a page. The page is turned whichever way shows them larger.
  const n = o.per, shapes: [number, number][] = n === 1 ? [[1, 1]] : n === 2 ? [[1, 2], [2, 1]] : n === 4 ? [[2, 2], [1, 4]] : [[2, 3], [3, 2], [1, 6]], tall = A4, flat = { w: A4.h, h: A4.w }
  // What goes on over several pages has no say in it: it fits any shape there is.
  const plain = blocks.filter(b => b.h < b.w * 1.6), sizes = (cw: number, ch: number) => plain.map(b => Math.min(cw / b.w, ch / b.h)).sort((a, b) => a - b)
  let best = { k: 0, page: tall, cols: 1, rows: n as number, cw: 0, ch: 0 }
  for (const page of [tall, flat]) for (const [cols, rows] of shapes) {
    const cw = (page.w - EDGE * 2 - (cols - 1) * GAP) / cols, ch = (page.h - EDGE * 2 - top - foot - (rows - 1) * GAP) / rows, k = plain.length ? sizes(cw, ch).reduce((a, b) => a + b, 0) : cw
    if (k > best.k * 1.02) best = { k, page, cols, rows, cw, ch }
  }
  const { page, cols, rows, cw, ch } = best, usual = sizes(cw, ch)[plain.length >> 1] ?? Infinity
  // A long note is as large as the slides are, and takes as many places as it needs.
  blocks = blocks.flatMap(b => { const k = Math.min(cw / b.w, usual); return tooTall(b, b.w * k, ch, 0.6) ? divide(b, b.w * k, ch, cut).map(q => ({ ...q, k })) : [b] })
  blocks.forEach((b, i) => {
    const at = i % n
    if (!at) leaves.push({ w: page.w, h: page.h, boxes: [], slides: [] })
    const leaf = leaves[leaves.length - 1], k = b.k ?? Math.min(cw / b.w, ch / b.h), x = EDGE + (at % cols) * (cw + GAP) + (cw - b.w * k) / 2, y = EDGE + top + Math.floor(at / cols) * (ch + GAP) + (rows > 1 ? 0 : (ch - b.h * k) / 2)
    leaf.boxes.push(...placed(b, x, y, k)); leaf.slides = [...new Set([...leaf.slides, ...b.slides])]
  })
  return leaves
}

/** "1-4, 9, 12-" as page numbers, out of so many. Null when it makes no sense. */
export function range(text: string, total: number): number[] | null {
  const out = new Set<number>()
  for (const part of text.split(/[,\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)?\s*(?:([-–—])\s*(\d+)?)?$/)
    if (!m || (!m[1] && !m[3])) return null
    const a = m[1] ? +m[1] : 1, b = m[2] ? (m[3] ? +m[3] : total) : a
    for (let i = Math.max(1, Math.min(a, b)); i <= Math.min(total, Math.max(a, b)); i++) out.add(i)
  }
  return [...out].sort((x, y) => x - y)
}
/** Page numbers as briefly as they can be written. */
export function brief(n: number[]): string {
  const out: string[] = []
  for (let i = 0; i < n.length;) { let j = i; while (n[j + 1] === n[j] + 1) j++; out.push(j > i + 1 ? `${n[i]}-${n[j]}` : n.slice(i, j + 1).join(', ')); i = j + 1 }
  return out.join(', ')
}
