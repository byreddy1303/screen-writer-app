import type { Border, Motif } from './cloth'

export type PenKind = 'fountain' | 'ball' | 'pencil' | 'brush' | 'nib' | 'chalk' | 'marker'
/** Drawn from one end to the other. The second row repeats along the way. */
export type LineKind = 'line' | 'arrow' | 'darrow' | 'curve' | WaveKind
export type WaveKind = 'wave' | 'zigzag' | 'loops' | 'clock'
/** Drawn in a box. */
export type BoxKind =
  | 'rect' | 'round' | 'ellipse' | 'triangle' | 'rtri' | 'diamond' | 'para' | 'trap' | 'penta' | 'hexa' | 'star' | 'cloud' | 'bubble' | 'cyl'
  | 'brace' | 'bracket' | 'check' | 'cross' | 'axes' | 'table'
  | 'and' | 'or' | 'not' | 'nand' | 'nor' | 'xor' | 'flip'
export type ShapeKind = LineKind | BoxKind
export type Tool =
  | PenKind | 'area' | 'eraser' | 'select' | 'shape' | 'text' | 'note' | 'cover' | 'laser' | 'fade' | 'spot' | 'stamp'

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
  /** Other ways to it, from what the site itself calls the message or row it is in. They hold when the page is built again or put in another order. */
  names?: string[]
  /** The letters just before the spot and those from it on, to find the same words wherever they are now. */
  near?: [string, string]
  x: number
  y: number
  /** Width when drawn. Present only where ink should also scale: our own pages, slides and pictures. */
  w?: number
  /** Height when drawn, for slides and pictures on websites. */
  h?: number
  /** Written entirely inside a box that hides what overflows, so it is hidden with the rest. */
  within?: true
  /** In a typed note: the letter in its paragraph, counted as the editor counts them. */
  at?: number
  /** For what marks words, such as an underline or a ring: `at` is the first letter of them, and this comes after their last. */
  to?: number
  /** Those words have been taken out, so it isn't to be seen until they are back. */
  lost?: true
  /** Beside the words rather than on them, so it goes up and down with their line, but not along it. */
  side?: true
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
  /** For pen strokes, highlighter and typed words: what they are made of, such as gold. See finish.ts. Where that isn't known, `color` stands in for it. */
  finish?: string
  /** It lies on dark paper, so a finish that has colours of its own is made paler. */
  onDark?: boolean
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
  /** Already shaped by hand.ts: points lie on the finished curve, and the third number is the ink's half-width as a share of `size`. */
  made?: 1
  /** Highlighter written on something dark, so it has to lighten instead of darken. */
  glow?: boolean
  /**
   * A shape, drawn in this pen. `pts` holds only its corners, and the line
   * between them is straight. `poly` is an outline with no name of its own, and
   * `cut` a piece that the precise eraser left of a shape, which isn't one any more.
   */
  kind?: ShapeKind | 'poly' | 'cut'
  /** The two points a shape was pulled between: x, y, x, y. It is drawn again from them when it is resized. */
  from?: number[]
  /** For a line that repeats: how long one wave is, and how far it swings to each side. */
  wave?: [number, number]
  /** For a curved arrow: how far it bows out, as a share of its length. Below zero it bows the other way. */
  bend?: number
  /** For a table: columns and rows. */
  cells?: [number, number]
  /** Its inside is tinted. */
  tint?: boolean
  /** Highlighter that fills the inside of `pts`. With `smooth` at 0 its sides are straight. */
  area?: boolean
}
/** A shape from before 2.0. New ones are strokes, so that they can be drawn in any pen. */
export interface Shape extends Base {
  type: 'shape'; kind: 'line' | 'arrow' | 'rect' | 'ellipse' | 'triangle'; size: number; alpha: number; a: Pt; b: Pt; fill: boolean
}
export type FontKind = 'sans' | 'hand' | 'serif' | 'mono'
/**
 * Typed words. A line starting "- " gets a bullet, "[] " a box to tick and
 * "# " is a heading. With a width, long lines wrap.
 */
export interface TextItem extends Base { type: 'text'; at: Pt; text: string; size: number; font: FontKind; /** One of the typefaces in faces.json, or one of the Mac's own by name. Versions before 2.1 don't know it and use `font`. */ face?: string; w?: number; bold?: true }
export interface Note extends Base { type: 'note'; at: Pt; w: number; text: string; face?: string }
export interface Cover extends Base { type: 'cover'; at: Pt; w: number; h: number; open: boolean }

/** A photo or picture. The file itself is kept once, under `src`. */
export interface Picture extends Base { type: 'image'; at: Pt; w: number; h: number; src: string }
/** One press of a carved block. `at` is its middle. */
export interface Stamp extends Base { type: 'stamp'; at: Pt; size: number; motif: Motif; turn?: number }
/** A strip of woven border, stuck down like tape. */
export interface Tape extends Base { type: 'tape'; a: Pt; b: Pt; size: number; border: Border; way: number }

export type Item = Stroke | Shape | TextItem | Note | Cover | Picture | Stamp | Tape
export interface SavedInk { v: 1; title: string; updated: number; items: Item[] }

export interface PenStyle { color: string; size: number; alpha: number; finish?: string }
export interface Prefs {
  tool: Tool
  pen: PenKind
  pens: Record<PenKind, PenStyle>
  shape: PenStyle & {
    kind: ShapeKind; fill: boolean; pen: PenKind
    /** For lines that repeat: how many waves to a stretch of 140, and how high. */
    waves: number; height: number
    bend: number; cols: number; rows: number
  }
  /** The free-form highlighter. */
  area: { color: string; alpha: number; finish?: string }
  /** Scribbling over ink and holding still rubs it out. */
  scribble: boolean
  text: { color: string; size: number; font: FontKind; face?: string; bold: boolean; finish?: string }
  /** The lettering that handwriting is turned into. */
  words: { font: FontKind; face?: string }
  stamp: { what: 'motif' | 'border'; motif: Motif; border: Border; way: number; color: string; size: number }
  /** How many times each stroke is repeated around a centre. 0 for ordinary writing. */
  mirror: 0 | 2 | 4 | 8 | 12
  note: { color: string; face?: string }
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
  shape: { color: '#d3233b', size: 4, alpha: 1, kind: 'arrow', fill: false, pen: 'ball', waves: 5, height: 10, bend: 0.3, cols: 4, rows: 4 },
  area: { color: '#ffe03d', alpha: 0.75 },
  scribble: true,
  text: { color: '#1d2f8f', size: 22, font: 'sans', bold: false },
  words: { font: 'hand' },
  stamp: { what: 'motif', motif: 'mango', border: 'temple', way: 0, color: '#b0135a', size: 90 },
  mirror: 0,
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
  sans: '"Anek Latin Variable", "Anek Telugu Variable", "Avenir Next", "Segoe UI", system-ui, sans-serif',
  hand: 'Kalam, Noteworthy, "Bradley Hand", "Segoe Print", "Comic Neue", cursive',
  serif: '"Eczar Variable", "Tiro Telugu", Charter, "Iowan Old Style", Georgia, serif',
  mono: 'Menlo, "SF Mono", Consolas, monospace',
}

export function mergePrefs(saved: Partial<Prefs> | undefined): Prefs {
  const base = structuredClone(DEFAULT_PREFS)
  if (!saved) return base
  // Handwriting used to be neatened by itself, word by word, for those who had set it so. It looked as if somebody were moving the ink about.
  const { neat: _, ...rest } = saved as Partial<Prefs> & { neat?: number }, out = { ...base, ...rest }
  out.pens = { ...base.pens, ...saved.pens }
  for (const k of ['shape', 'area', 'text', 'words', 'note', 'eraser', 'dock', 'stamp'] as const) {
    // Up to 2.0 a marker was saved over `stamp` by mistake, so take only what has the right shape.
    Object.assign(out, { [k]: { ...base[k], ...(typeof saved[k] === 'object' ? saved[k] : undefined) } })
  }
  return out
}
