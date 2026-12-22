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
export interface Box { key: string | null; x: number; y: number; w: number; h: number }
export interface Leaf { w: number; h: number; boxes: Box[]; /** The slides on it, for its place in the contents. */ slides: string[] }
interface Block { w: number; h: number; boxes: Box[]; slide: string }

export const A4 = { w: 595.28, h: 841.89 }, GAP = 14, EDGE = 26

/** A slide with its notes as one thing, or as several when they go on pages of their own. */
function blocksOf(p: Part, o: Options): Block[] {
  const one = (key: string, w: number, h: number): Block => ({ w, h, boxes: [{ key, x: 0, y: 0, w, h }], slide: p.slide }), slide = one(p.slide, p.w, p.h)
  if (o.where === 'none' || o.where === 'end') return [slide]
  if (o.where === 'only') return p.notes.map(n => one(n.key, n.w, n.h))
  if (o.where === 'after') return [slide, ...p.notes.map(n => one(n.key, n.w, n.h)), ...(o.lines && !p.notes.length ? [{ ...one('', p.w, p.h), boxes: [{ key: null, x: 0, y: 0, w: p.w, h: p.h }] }] : [])]
  // Beside or below, a note slide that has grown far past its slide is made smaller, though never too small to read.
  const across = o.where === 'beside', fit = p.notes.map(n => { const k = Math.max(0.5, Math.min(1, across ? (p.w * 1.35) / n.w : p.w / n.w, across ? 4 : 4)); return { key: n.key as string | null, w: n.w * k, h: n.h * k } })
  if (!fit.length && o.lines) fit.push({ key: null, w: across ? p.w * 0.75 : p.w, h: across ? p.h : p.h * 0.6 })
  const boxes: Box[] = [{ key: p.slide, x: 0, y: 0, w: p.w, h: p.h }]
  let at = across ? 0 : p.h + GAP
  for (const n of fit) { boxes.push({ ...n, x: across ? p.w + GAP : 0, y: at }); at += n.h + GAP }
  return [{ w: Math.max(...boxes.map(b => b.x + b.w)), h: Math.max(...boxes.map(b => b.y + b.h)), boxes, slide: p.slide }]
}
const placed = (b: Block, x: number, y: number, k: number): Box[] => b.boxes.map(q => ({ key: q.key, x: x + q.x * k, y: y + q.y * k, w: q.w * k, h: q.h * k }))

export function plan(parts: Part[], o: Options): Leaf[] {
  const blocks = parts.flatMap(p => blocksOf(p, o))
  if (o.where === 'end') blocks.push(...parts.flatMap(p => p.notes.map((n): Block => ({ w: n.w, h: n.h, boxes: [{ key: n.key, x: 0, y: 0, w: n.w, h: n.h }], slide: p.slide }))))
  if (!blocks.length) return []
  if (o.paper === 'same') {
    // One to a page, each page just big enough. Anything written round it needs a margin to stand in.
    const top = o.title ? 24 : 0, foot = o.numbers ? 20 : 0
    return blocks.map(b => { const m = b.boxes.length > 1 ? GAP : 0; return { w: b.w + m * 2, h: b.h + m * 2 + top + foot, boxes: placed(b, m, m + top, 1), slides: [b.slide] } })
  }
  const top = o.title ? 24 : 0, foot = o.numbers ? 16 : 0, leaves: Leaf[] = []
  if (o.per === 'fit') {
    // Down the page at full width, each as tall as it comes out, and on to the next page when one doesn't fit.
    const { w: W, h: H } = A4, room = { w: W - EDGE * 2, h: H - EDGE * 2 - top - foot }
    let leaf: Leaf | null = null, y = 0
    for (const b of blocks) {
      const k = Math.min(room.w / b.w, room.h / b.h), h = b.h * k
      if (!leaf || y + h > EDGE + top + room.h + 0.5) { leaf = { w: W, h: H, boxes: [], slides: [] }; leaves.push(leaf); y = EDGE + top }
      leaf.boxes.push(...placed(b, EDGE + (room.w - b.w * k) / 2, y, k)); if (!leaf.slides.includes(b.slide)) leaf.slides.push(b.slide)
      y += h + GAP
    }
    return leaves
  }
  // So many to a page. The page is turned whichever way shows them larger.
  const n = o.per, shapes: [number, number][] = n === 1 ? [[1, 1]] : n === 2 ? [[1, 2], [2, 1]] : n === 4 ? [[2, 2], [1, 4]] : [[2, 3], [3, 2], [1, 6]], tall = A4, flat = { w: A4.h, h: A4.w }
  let best = { k: 0, page: tall, cols: 1, rows: n as number }
  const mean = blocks.reduce((a, b) => ({ w: Math.max(a.w, b.w), h: a.h + b.h / blocks.length }), { w: 0, h: 0 })
  for (const page of [tall, flat]) for (const [cols, rows] of shapes) { const cw = (page.w - EDGE * 2 - (cols - 1) * GAP) / cols, ch = (page.h - EDGE * 2 - top - foot - (rows - 1) * GAP) / rows, k = Math.min(cw / mean.w, ch / mean.h); if (k > best.k * 1.02) best = { k, page, cols, rows } }
  const { page, cols, rows } = best, cw = (page.w - EDGE * 2 - (cols - 1) * GAP) / cols, ch = (page.h - EDGE * 2 - top - foot - (rows - 1) * GAP) / rows
  blocks.forEach((b, i) => {
    const at = i % n
    if (!at) leaves.push({ w: page.w, h: page.h, boxes: [], slides: [] })
    const leaf = leaves[leaves.length - 1], k = Math.min(cw / b.w, ch / b.h), x = EDGE + (at % cols) * (cw + GAP) + (cw - b.w * k) / 2, y = EDGE + top + Math.floor(at / cols) * (ch + GAP) + (rows > 1 ? 0 : (ch - b.h * k) / 2)
    leaf.boxes.push(...placed(b, x, y, k)); if (!leaf.slides.includes(b.slide)) leaf.slides.push(b.slide)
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
