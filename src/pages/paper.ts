import type { Paper } from '../platform/library'

/** A4 at 96 dpi. Notebook pages are always measured in these units, whatever the zoom. */
export const PAGE = { w: 794, h: 1123 }
export const PAPERS: { id: Paper; label: string }[] = [
  { id: 'ruled', label: 'Ruled' }, { id: 'grid', label: 'Squared' }, { id: 'dots', label: 'Dotted' }, { id: 'plain', label: 'Plain' },
  { id: 'khadi', label: 'Khadi' }, { id: 'cornell', label: 'Cornell' }, { id: 'graph', label: 'Graph' }, { id: 'iso', label: 'Isometric' },
  { id: 'muggu', label: 'Muggu' }, { id: 'todo', label: 'To do' }, { id: 'planner', label: 'Week' }, { id: 'black', label: 'Board' }, { id: 'slate', label: 'Slate' },
]
export const isDark = (p?: Paper) => p === 'black' || p === 'slate'

export interface Mark { x1: number; y1: number; x2: number; y2: number; color: string; w: number }
export const backdrop = (p: Paper) => ({ black: '#24332f', slate: '#1b2142', khadi: '#f6f0e2' } as Partial<Record<Paper, string>>)[p] ?? '#fdfdfb'

/** Papers whose pattern only has to go on when a page is made longer. The others have parts that belong at its foot. */
const plain = (p: Paper) => p !== 'cornell' && p !== 'planner' && p !== 'todo'
/** Where the first line runs. Small pages, such as slides, get rules scaled to suit rather than a few huge ones. */
export const topOf = (tall: number) => (tall > 800 ? 112 : 64)

/**
 * Rules and dots as plain marks, so the screen, pictures and PDFs all draw the
 * same page. `tall` is how long the page was to begin with: a longer one goes
 * on as it began.
 */
export function marks(p: Paper, { w, h } = PAGE, tall = h): Mark[] {
  if (h > tall && !plain(p)) return [...marks(p, { w, h: tall }), ...marks('ruled', { w, h }, tall).filter(m => m.y1 === m.y2 && m.y1 > tall + 6)]
  const out: Mark[] = [], blue = '#b9cfe9', pink = '#ee8f9d'
  const line = (x1: number, y1: number, x2: number, y2: number, color: string, t: number) => out.push({ x1, y1, x2, y2, color, w: t }), dot = (x: number, y: number, color: string, t: number) => line(x, y, x, y, color, t)
  const box = (x: number, y: number, s: number, color: string) => { line(x, y, x + s, y, color, 1.2); line(x + s, y, x + s, y + s, color, 1.2); line(x + s, y + s, x, y + s, color, 1.2); line(x, y + s, x, y, color, 1.2) }
  const top = topOf(tall)
  switch (p) {
    case 'ruled': case 'khadi':
      for (let y = top; y < h - 24; y += 32) line(0, y, w, y, p === 'khadi' ? '#dccfb2' : blue, 1)
      if (p === 'ruled') line(Math.min(92, w * 0.12), 0, Math.min(92, w * 0.12), h, pink, 1.2)
      break
    case 'grid': case 'slate': {
      const c = p === 'slate' ? '#34407a' : '#d3e0f0'
      for (let x = 21; x < w; x += 24) line(x, 0, x, h, c, 0.8)
      for (let y = 21; y < h; y += 24) line(0, y, w, y, c, 0.8)
      break
    }
    case 'dots': for (let y = 21; y < h; y += 24) for (let x = 21; x < w; x += 24) dot(x, y, '#a9bdd8', 2); break
    case 'graph':
      for (let i = 0, x = 17; x < w; x += 7.6, i++) line(x, 0, x, h, i % 5 ? '#d9ebdd' : '#a3cdb0', i % 5 ? 0.5 : 0.9)
      for (let i = 0, y = 17; y < h; y += 7.6, i++) line(0, y, w, y, i % 5 ? '#d9ebdd' : '#a3cdb0', i % 5 ? 0.5 : 0.9)
      break
    case 'iso': {
      const s = 26, k = s * Math.tan(Math.PI / 6)
      for (let x = 0; x < w; x += s) line(x, 0, x, h, '#d6e2ee', 0.7)
      for (let y = -w * 0.6; y < h + w * 0.6; y += 2 * k) { line(0, y, w, y + w * Math.tan(Math.PI / 6), '#d6e2ee', 0.7); line(0, y, w, y - w * Math.tan(Math.PI / 6), '#d6e2ee', 0.7) }
      break
    }
    // Rows of dots, every other row set between, as they are laid out in rice flour before the lines are drawn.
    case 'muggu': for (let r = 0, y = 48; y < h - 30; y += 34, r++) for (let x = r % 2 ? 57 : 40; x < w - 30; x += 34) dot(x, y, '#c0476f', 3.4); break
    case 'cornell': {
      const x = w * 0.29, foot = h - h * 0.17
      for (let y = top + 32; y < foot - 8; y += 32) line(x, y, w, y, blue, 1)
      line(0, top, w, top, pink, 1.4); line(x, top, x, foot, pink, 1.4); line(0, foot, w, foot, pink, 1.4)
      break
    }
    case 'todo':
      for (let y = top; y < h - 40; y += 40) { box(48, y - 25, 16, '#8a97b8'); line(80, y, w - 40, y, blue, 1) }
      break
    case 'planner': {
      const rows = 4, g = 14, bw = (w - 3 * 28) / 2, bh = (h - top - (rows + 1) * g) / rows
      for (let i = 0; i < 8; i++) {
        const x = 28 + (i % 2) * (bw + 28), y = top + g + Math.floor(i / 2) * (bh + g)
        line(x, y, x + bw, y, '#b0135a', 2)
        for (let r = y + 34; r < y + bh - 6; r += 28) line(x, r, x + bw, r, '#d7e1ee', 0.9)
      }
      break
    }
  }
  return out
}

/** Only the marks that fall in the room added beside or beneath a page. */
export function roomMarks(p: Paper, size: { w: number; h: number }, own: { x: number; y: number; right: number }, tall = size.h): Mark[] {
  return marks(plain(p) ? p : 'ruled', size, tall).flatMap(m => {
    const out: Mark[] = [], flat = m.y1 === m.y2, up = m.x1 === m.x2
    if (!flat && !up) return []
    if (flat && up) return m.x1 > own.x + 4 || m.y1 > own.y + 4 ? [m] : []
    if (flat) { if (m.y1 > own.y + 6) out.push(m); else if (own.right && m.x2 > own.x) out.push({ ...m, x1: own.x + 14, x2: m.x2 - 14 }) }
    else if (m.x1 > own.x + 2) out.push(m); else if (m.y2 > own.y && p !== 'ruled') out.push({ ...m, y1: own.y })
    return out
  })
}

export function drawPaper(c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, p: Paper, scale: number, size = PAGE, own?: { x: number; y: number; right: number }, tall = size.h) {
  c.save()
  c.setTransform(scale, 0, 0, scale, 0, 0)
  c.fillStyle = backdrop(p); c.fillRect(0, 0, size.w, size.h)
  if (p === 'khadi') { fibres(c, { w: size.w, h: tall }); if (size.h > tall) { c.save(); c.translate(0, tall); fibres(c, { w: size.w, h: size.h - tall }); c.restore() } }
  c.lineCap = 'round'
  for (const m of own ? roomMarks(p, size, own, tall) : marks(p, size, tall)) {
    c.strokeStyle = m.color; c.lineWidth = m.w
    c.beginPath(); c.moveTo(m.x1, m.y1); c.lineTo(m.x2, m.y2 + (m.x1 === m.x2 && m.y1 === m.y2 ? 0.01 : 0)); c.stroke()
  }
  c.restore()
}

/** Flecks of cotton and husk, as in handmade paper. The same ones every time, so a page never changes its face. */
function fibres(c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, { w, h }: { w: number; h: number }) {
  let s = 41
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < (w * h) / 5200; i++) {
    const x = r() * w, y = r() * h, a = r() * 6.3, l = 3 + r() * 11
    c.strokeStyle = r() > 0.35 ? 'rgba(196,170,120,.34)' : 'rgba(255,255,255,.8)'; c.lineWidth = 0.5 + r() * 0.5
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + r() * 3, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke()
  }
}
