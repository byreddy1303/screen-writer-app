import { luminance } from '../core/paint'
import { backdrop, isDark, topOf } from '../pages/paper'
import type { Paper } from '../platform/library'
import { ACROSS, footOf, SLIDE, TEXT, treeOf, type Board, type Card, type Size, type Tree } from './graph'

/**
 * Typing straight on a page of paper, in among the handwriting. The page has a
 * board of its own, like the one on a white note slide and with everything
 * that can go on it, but it stays the page it is: it grows only downwards,
 * plain words have no frame round them, and on ruled paper they sit on the
 * lines. All of this is measured as on the board, 800 across the page.
 */
export interface Setting {
  /** From one side to the other, with any room added beside the page. */
  w: number
  /** From one line to the next, and where the first of them runs on paper that has any. */
  lead: number; first: number | null
  /** How large the writing is. */
  type: number
  /** Where typing begins when nobody has pointed to a place: how far in, and on which line of an empty page. */
  left: number; top: number
  dark: boolean
  /** The colour of the paper, for what shouldn't have its lines running through it. */
  paper: string
}
/** What words are picked out in on dark paper, where the usual colour wouldn't show. */
export const CHALK = '#ffd98a'
/** Whether writing in this colour can be read on this paper, or on a white slide. */
export const shows = (s: Setting | null, ink: string) => Math.abs(luminance(ink) - (s?.dark ? 0.05 : 1)) > 0.3
/** How large writing on a white slide is. */
export const TYPE = 16
/** From the edge of a card to its writing. */
export const PAD = { x: 17, y: 8 }

/** Papers with lines to keep to: how far apart they are, in the page's own units, and where they begin. */
const RULES: Partial<Record<Paper, [number, 'top' | number]>> = { ruled: [32, 'top'], khadi: [32, 'top'], cornell: [32, 'top'], todo: [40, 'top'], grid: [24, 21], dots: [24, 21], slate: [24, 21] }

export function settingOf(paper: Paper, own: Size, wide = own.w): Setting {
  const u = own.w / ACROSS, r = RULES[paper], lead = r ? r[0] / u : 28, margin = paper === 'ruled' ? Math.min(92, own.w * 0.12) + 10 : paper === 'cornell' ? own.w * 0.29 + 10 : paper === 'todo' ? 80 : own.w * 0.055
  return { w: wide / u, lead, first: r ? (r[1] === 'top' ? topOf(own.h) : r[1]) / u : null, type: r ? Math.max(15, Math.min(19, lead * (lead > 30 ? 0.56 : 0.66))) : 17, left: margin / u - PAD.x, top: (r ? (r[1] === 'top' ? topOf(own.h) : r[1] + 48) : 64) / u, dark: isDark(paper), paper: backdrop(paper) }
}
/** Put a page's setting on what holds the typing. */
export function dress(el: HTMLElement, s: Setting) {
  el.classList.add('typed'); el.classList.toggle('lined', s.first !== null); el.classList.toggle('chalk', s.dark)
  el.style.setProperty('--page', s.paper); el.style.setProperty('--lead', `${s.lead.toFixed(3)}px`); el.style.setProperty('--type', `${s.type.toFixed(2)}px`)
}

/** How large a card's writing is. Larger writing takes two lines of the paper, or as many as it needs. */
export const typeOf = (s: Setting, c: Pick<Card, 'size'>) => { const type = s.type * (c.size ?? 1); return { type, lead: s.lead * Math.max(1, Math.ceil((type * 1.2) / s.lead)) } }

const rises = new Map<string, number>()
let pen: CanvasRenderingContext2D | null = null
/** How far under the middle of a line its letters stand, for writing one unit large. */
function riseOf(font: string) {
  let r = rises.get(font)
  if (r !== undefined) return r
  pen ??= document.createElement('canvas').getContext('2d')!
  pen.font = `100px ${font}`
  const m = pen.measureText('x'); r = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 200
  // Until a typeface has arrived, what is measured is another one.
  if (document.fonts.check(`100px ${font}`)) rises.set(font, r)
  return r
}
const USUAL = '"Anek Latin Variable", "Anek Telugu Variable", sans-serif'
/** How far under the top of a card its first line is written, and so where a line of the paper should run. */
export const dropOf = (s: Setting, c: Pick<Card, 'size' | 'font'>) => { const { type, lead } = typeOf(s, c); return PAD.y + lead / 2 + riseOf(c.font ?? USUAL) * type + type * 0.16 }
/** The nearest place to `y` where a card's first line sits on a line of the paper, or the first one from there down. */
export function seat(s: Setting, c: Pick<Card, 'size' | 'font'>, y: number, down = false): number {
  if (s.first === null) return Math.max(0, Math.round(y))
  const drop = dropOf(s, c), n = (y + drop - s.first) / s.lead, least = Math.ceil((drop - s.first) / s.lead)
  return Math.round(s.first + Math.max(least, down ? Math.ceil(n - 0.04) : Math.round(n)) * s.lead - drop)
}
/** Where to put a card for its writing to begin at a place that was pressed. */
export const startAt = (s: Setting, c: Pick<Card, 'size' | 'font'>, p: { x: number; y: number }) => {
  const x = Math.max(0, Math.min(p.x - PAD.x, s.w - 170)), { lead } = typeOf(s, c)
  return { x: Math.round(x), y: s.first === null ? Math.max(0, Math.round(p.y - PAD.y - lead / 2)) : seat(s, c, s.first + Math.ceil((p.y - s.first) / s.lead) * s.lead - dropOf(s, c)) }
}
/** How wide something may be that begins at `x`. */
export const roomAt = (s: Setting, x: number) => Math.max(110, Math.round(s.w - x - 14))

/** Whether a card has to be shown as one, for having a mark or others joined to it, whatever is wanted. */
export const framed = (t: Tree, c: Card) => !!(c.mark || c.min || c.fold || t.kids.get(c.id)?.length) || (t.parent.get(c.id) ?? SLIDE) !== SLIDE
/** Whether a card is shown as a card or is only words. On paper it is words until it is given a box; on a white slide it is a card until its box is taken away. */
export const boxed = (t: Tree, c: Card, white = false) => c.id !== TEXT && (framed(t, c) || (white ? c.box !== false : !!c.box))

/** Nothing on a page may lie outside it, except below, where it can grow. */
export function within(s: Setting, b: Board): Board {
  let moved = false
  const cards = b.cards.map(c => { const w = Math.min(c.w, s.w), wide = c.fit ? Math.min(c.wide ?? 0, w) : w, x = Math.max(0, Math.min(c.x, Math.floor(s.w - wide))), y = Math.max(0, c.y); if (x === c.x && y === c.y && w === c.w) return c; moved = true; return { ...c, x, y, w } })
  return moved ? { ...b, cards } : b
}
/** How much longer a page has to be to hold what is typed on it. A little at a time, in steps that every ruling fits. */
export function longer(b: Board | undefined, own: Size): number {
  if (!b?.cards.length && !b?.more?.b) return 0
  const u = own.w / ACROSS, need = footOf(b) * u + 34 - own.h
  return Math.max(need > 0 ? Math.ceil(need / 96) * 96 : 0, Math.ceil((b.more?.b ?? 0) / 96) * 96)
}
export { treeOf }
