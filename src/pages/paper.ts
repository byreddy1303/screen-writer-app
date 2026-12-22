import type { Paper } from '../platform/library'

/** A4 at 96 dpi. Notebook pages are always measured in these units, whatever the zoom. */
export const PAGE = { w: 794, h: 1123 }
export const PAPERS: { id: Paper; label: string }[] = [
  { id: 'ruled', label: 'Ruled' }, { id: 'grid', label: 'Squared' }, { id: 'dots', label: 'Dotted' },
  { id: 'plain', label: 'Plain' }, { id: 'black', label: 'Board' },
]

export interface Mark { x1: number; y1: number; x2: number; y2: number; color: string; w: number }
export const backdrop = (p: Paper) => (p === 'black' ? '#24332f' : '#fdfdfb')

/** Rules and dots as plain marks, so the screen, pictures and PDFs all draw the same page. */
export function marks(p: Paper, { w, h } = PAGE): Mark[] {
  const out: Mark[] = [], blue = '#b9cfe9'
  if (p === 'ruled') {
    for (let y = 112; y < h - 24; y += 32) out.push({ x1: 0, y1: y, x2: w, y2: y, color: blue, w: 1 })
    out.push({ x1: 92, y1: 0, x2: 92, y2: h, color: '#ee8f9d', w: 1.2 })
  } else if (p === 'grid') {
    for (let x = 21; x < w; x += 24) out.push({ x1: x, y1: 0, x2: x, y2: h, color: '#d3e0f0', w: 0.8 })
    for (let y = 21; y < h; y += 24) out.push({ x1: 0, y1: y, x2: w, y2: y, color: '#d3e0f0', w: 0.8 })
  } else if (p === 'dots') {
    for (let y = 21; y < h; y += 24) for (let x = 21; x < w; x += 24) out.push({ x1: x, y1: y, x2: x, y2: y, color: '#a9bdd8', w: 2 })
  }
  return out
}

export function drawPaper(c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, p: Paper, scale: number, size = PAGE) {
  c.save()
  c.setTransform(scale, 0, 0, scale, 0, 0)
  c.fillStyle = backdrop(p); c.fillRect(0, 0, size.w, size.h)
  c.lineCap = 'round'
  for (const m of marks(p, size)) {
    c.strokeStyle = m.color; c.lineWidth = m.w
    c.beginPath(); c.moveTo(m.x1, m.y1); c.lineTo(m.x2, m.y2 + (m.x1 === m.x2 && m.y1 === m.y2 ? 0.01 : 0)); c.stroke()
  }
  c.restore()
}
