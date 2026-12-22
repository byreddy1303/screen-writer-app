export type PenKind = 'fountain' | 'ball' | 'pencil' | 'brush' | 'nib' | 'chalk' | 'marker'
export type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse' | 'triangle'
export type Tool =
  | PenKind | 'eraser' | 'select' | 'shape' | 'text' | 'note' | 'cover' | 'laser' | 'fade' | 'spot'

export interface Pt { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

/**
 * What an item is glued to. `x`/`y` is where the glued-to thing sat, in layer
 * coordinates, when the item was drawn. If it has moved since (the window got
 * narrower, an image loaded above it), the item is shifted by the same amount.
 */
export interface Anchor {
  path: string
  /** Text node index and character offset, when glued to a word rather than a box. */
  text?: [number, number]
  /** Start of the element's text, to notice when the path now finds something else. */
  sig?: string
  x: number
  y: number
  /** Width when drawn. Present only where ink should also scale: our own pages, slides and pictures. */
  w?: number
  /** Height when drawn, for slides and pictures on websites. */
  h?: number
  /** Written entirely inside a box that hides what overflows, so it is hidden with the rest. */
  within?: true
}

/**
 * Which coordinate space an item lives in: `page` scrolls with the document,
 * `screen` is fixed to the glass, `in:<path>` scrolls with a box inside the
 * page, and `on:<path>` rides on a bar or panel that holds its place while
 * things scroll past it.
 */
export type LayerKey = 'page' | 'screen' | `in:${string}` | `on:${string}`

interface Base {
  id: string; z: number; layer: LayerKey; anchor?: Anchor; color: string
  /** In a slide viewer that changes slides without changing address: which slide. 0 means every slide. */
  slide?: number
}

export interface Stroke extends Base {
  type: 'stroke'
  pen: PenKind
  size: number
  alpha: number
  /** Flat x, y, pressure triples. */
  pts: number[]
  /** True when the device gave no real pressure, so width follows speed instead. */
  sim: boolean
  smooth: number
  /** Piece left behind by the precise eraser: ends are cut, not tapered. */
  cut?: boolean
  /** Highlighter written on something dark, so it has to lighten instead of darken. */
  glow?: boolean
}
export interface Shape extends Base {
  type: 'shape'; kind: ShapeKind; size: number; alpha: number; a: Pt; b: Pt; fill: boolean
}
export type FontKind = 'sans' | 'hand' | 'serif' | 'mono'
export interface TextItem extends Base { type: 'text'; at: Pt; text: string; size: number; font: FontKind }
export interface Note extends Base { type: 'note'; at: Pt; w: number; text: string }
export interface Cover extends Base { type: 'cover'; at: Pt; w: number; h: number; open: boolean }

export type Item = Stroke | Shape | TextItem | Note | Cover
export interface SavedInk { v: 1; title: string; updated: number; items: Item[] }

export interface PenStyle { color: string; size: number; alpha: number }
export interface Prefs {
  tool: Tool
  pen: PenKind
  pens: Record<PenKind, PenStyle>
  shape: PenStyle & { kind: ShapeKind; fill: boolean }
  text: { color: string; size: number; font: FontKind }
  note: { color: string }
  eraser: { precise: boolean; size: number }
  inks: string[]
  markerInks: string[]
  smooth: number
  /** 0 = needs a firm hand, 1 = reacts to a light touch. */
  touch: number
  pressure: boolean
  snapShapes: boolean
  /** New ink sticks to the screen instead of the page. */
  pinned: boolean
  dock: { edge: 'top' | 'bottom' | 'left' | 'right'; pos: number }
  theme: 'auto' | 'light' | 'dark'
  /** The tray shows only the essentials. */
  small: boolean
}

export const PENS: PenKind[] = ['fountain', 'ball', 'pencil', 'brush', 'nib', 'chalk', 'marker']
export const isPen = (t: Tool): t is PenKind => (PENS as string[]).includes(t)

export const DEFAULT_PREFS: Prefs = {
  tool: 'fountain',
  pen: 'fountain',
  pens: {
    fountain: { color: '#1d2f8f', size: 5, alpha: 1 },
    ball: { color: '#14181f', size: 3, alpha: 1 },
    pencil: { color: '#3a3f47', size: 4, alpha: 0.9 },
    brush: { color: '#d3233b', size: 14, alpha: 1 },
    nib: { color: '#1d2f8f', size: 9, alpha: 1 },
    chalk: { color: '#ef7d1a', size: 9, alpha: 1 },
    marker: { color: '#ffe03d', size: 22, alpha: 0.75 },
  },
  shape: { color: '#d3233b', size: 4, alpha: 1, kind: 'arrow', fill: false },
  text: { color: '#1d2f8f', size: 22, font: 'sans' },
  note: { color: '#ffe98a' },
  eraser: { precise: false, size: 22 },
  inks: ['#14181f', '#1d2f8f', '#d3233b', '#0f8a5f', '#ef7d1a', '#ffffff'],
  markerInks: ['#ffe03d', '#8ff07c', '#ff9ccb', '#86d8ff', '#ffc265', '#c9b2ff'],
  smooth: 0.45,
  touch: 0.5,
  pressure: true,
  snapShapes: true,
  pinned: false,
  dock: { edge: 'bottom', pos: 0.5 },
  theme: 'auto',
  small: false,
}

export const FONTS: Record<FontKind, string> = {
  sans: '"Avenir Next", "Segoe UI", system-ui, sans-serif',
  hand: 'Noteworthy, "Bradley Hand", "Segoe Print", "Comic Neue", cursive',
  serif: 'Charter, "Iowan Old Style", Georgia, serif',
  mono: 'Menlo, "SF Mono", Consolas, monospace',
}

export function mergePrefs(saved: Partial<Prefs> | undefined): Prefs {
  const base = structuredClone(DEFAULT_PREFS)
  if (!saved) return base
  const out = { ...base, ...saved }
  out.pens = { ...base.pens, ...saved.pens }
  for (const k of ['shape', 'text', 'note', 'eraser', 'dock'] as const) {
    Object.assign(out, { [k]: { ...base[k], ...saved[k] } })
  }
  return out
}
