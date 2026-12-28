/**
 * The colour panel: a shade card of inks, and under it what they can be made
 * of. Each finish is shown on the very words it would change. The tray has one,
 * and so do the bars over typed words.
 */
import { h } from './dom'
import { brightFor, clothFor, FINISHES, finishOf, ownColours, standIn } from './finish'
import { bounds } from './geometry'
import { atNight, isMarker, loadFace, luminance, paint } from './paint'
import type { Item, PenKind, Rect, Stroke, TextItem } from './types'

/** Inks that can be read on paper, and white for dark slides. */
export const SHADES = [
  ['Kajal', '#14181f'], ['Slate', '#4a5470'], ['Neel', '#1d2f8f'], ['Sky', '#2a6fd6'], ['Teal', '#0b7285'], ['Leaf', '#0f8a5f'], ['Mehendi', '#5f7a12'], ['Haldi', '#c98f00'],
  ['Kesari', '#ef7d1a'], ['Sindoor', '#e0401c'], ['Madder', '#d3233b'], ['Rani', '#b0135a'], ['Jamun', '#6b3590'], ['Kattha', '#7a4526'], ['White', '#ffffff'],
] as const
/** For highlighters and sticky notes, which have to let words be read. */
export const PALE = [['Haldi', '#ffe03d'], ['Leaf', '#8ff07c'], ['Rani', '#ff9ccb'], ['Neel', '#86d8ff'], ['Kesari', '#ffc265'], ['Jamun', '#c9b2ff'], ['Mint', '#a5f0da']] as const

export interface Colours {
  color: string
  finish?: string
  /** What every finish is shown on, and something that changes when it does. `under` are the words that a highlighter lies on. */
  sample: readonly Item[]; under?: readonly Item[]; about: string
  /** The paper is dark, and whether ink that was meant for white paper turns pale there by itself, as it does in a note at night. */
  dark: boolean; turns?: boolean
  /** Whether it can be made of something, which a sticky note can't. */
  made: boolean
  /** It is about something selected, and not about what is in hand. */
  picked?: boolean
  shades?: readonly (readonly [string, string])[]
  /** For typed words, which have an ink of their own that suits the paper: what that is called, and whether it is what they have. */
  usual?: { name: string; is: boolean }
}
export interface Uses {
  /** Null is the usual ink. */
  ink(color: string | null): void
  make(finish: string | undefined): void
  /** Go on writing in what the selected words have. */
  keep?(): void
  /** Leaves out the choice of any colour at all, whose window would take the keyboard from the page. */
  few?: true
}

/** The size of one sample, and how much of it the words may fill. */
const W = 78, H = 38, ROOM = { w: 72, h: 33 }
const breath = () => new Promise(r => setTimeout(r))

export class Palette {
  readonly el = h('div', { class: 'palette' })
  private now!: Colours
  private shades = h('div', { class: 'shades', role: 'group', 'aria-label': 'Inks' })
  private any = h('input', { type: 'color', 'aria-label': 'Choose any colour' })
  private anyway = h('label', { class: 'shade any', title: 'Any colour' }, this.any)
  private makes = h('div', { class: 'makes' })
  private keep = h('button', { type: 'button', class: 'keepit', onclick: () => this.uses.keep?.() }, 'Write with this from now on')
  private tiles: { id?: string; takes: boolean; b: HTMLButtonElement; c: HTMLCanvasElement; shows: string }[] = []
  private run = 0

  constructor(private uses: Uses) {
    this.any.addEventListener('input', () => uses.ink(this.any.value))
    const row = (label: string, list: { id?: string; name: string; takes: boolean }[]) => h('div', { class: 'finishes', role: 'group', 'aria-label': label }, ...list.map(f => {
      const c = h('canvas', { width: W * 2, height: H * 2 }), b = h('button', { type: 'button', class: 'make', 'aria-label': f.name, onclick: () => uses.make(f.id) }, c, h('span', {}, f.name))
      this.tiles.push({ id: f.id, takes: f.takes, b, c, shows: '' })
      return b
    }))
    const all = FINISHES.map(f => ({ id: f.id, name: f.name, takes: !!f.tinted }))
    this.makes.append(h('h3', {}, 'In this ink'), row('In this ink', [{ name: 'Plain', takes: true }, ...all.filter(f => f.takes)]), h('h3', {}, 'With their own colours'), row('With their own colours', all.filter(f => !f.takes)))
    this.el.append(this.shades, this.makes, this.keep)
    // Pressing something here must not take the typing away from the words it is about.
    this.el.addEventListener('mousedown', e => { if (!(e.target as Element).closest('.any')) e.preventDefault() })
  }

  /** Show what is so now. Only the samples that have changed are drawn again. */
  set(n: Colours) {
    const list = n.shades ?? (n.usual ? SHADES.slice(0, -1) : SHADES), own = finishOf(n.finish), bare = (!own || !!own.tinted) && !n.usual?.is, card = `${n.usual?.name} ${list.map(s => s[1]).join()}`
    this.now = n
    if (this.shades.dataset.card !== card) {
      this.shades.dataset.card = card
      this.shades.replaceChildren(...(n.usual ? [h('button', { type: 'button', class: 'shade usual', title: n.usual.name, 'aria-label': n.usual.name, onclick: () => this.uses.ink(null) })] : []), ...list.map(([name, c]) => h('button', { type: 'button', class: 'shade', title: name, 'aria-label': name, 'data-c': c, style: `--c:${c}`, onclick: () => this.uses.ink(c) })), ...(this.uses.few ? [] : [this.anyway]))
    }
    let found = false
    for (const b of this.shades.querySelectorAll<HTMLElement>('[data-c]')) { const on = bare && b.dataset.c === n.color.toLowerCase(); found ||= on; b.setAttribute('aria-pressed', String(on)) }
    this.shades.querySelector('.usual')?.setAttribute('aria-pressed', String(!!n.usual?.is))
    this.anyway.classList.toggle('on', bare && !found); this.anyway.style.cssText = bare && !found ? `--c:${n.color}` : ''
    if (/^#[0-9a-f]{6}$/i.test(n.color) && this.any.value !== n.color.toLowerCase()) this.any.value = n.color
    this.makes.hidden = !n.made; this.keep.hidden = !this.uses.keep || !n.made || !n.picked
    for (const t of this.tiles) t.b.setAttribute('aria-pressed', String((t.id ?? '') === (own?.id ?? '')))
    if (n.made) void this.draw()
  }

  /** One sample at a time, the chosen one first, so that the panel is there at once and nothing has to wait for it. */
  private async draw() {
    const run = ++this.run, faces = [...new Set(this.now.sample.flatMap(i => (i.type === 'text' && i.face ? [i.face] : [])))]
    if (faces.length) await Promise.all(faces.map(loadFace))
    const order = [...this.tiles].sort((a, b) => +(b.b.getAttribute('aria-pressed') === 'true') - +(a.b.getAttribute('aria-pressed') === 'true'))
    for (const t of order) {
      if (run !== this.run) return
      const n = this.now, f = finishOf(t.id), ink = t.takes ? n.color : standIn(f!, !!n.under), shows = `${ink} ${n.dark} ${n.turns} ${n.about}`
      if (t.shows === shows) continue
      show(t.c, n, ink, t.id); t.c.classList.toggle('night', !n.under && (n.dark || luminance(ink) > 0.8)); t.shows = shows
      await breath()
    }
  }
}

/** Draw the sample in the middle of a canvas, as large as it goes. */
function show(c: HTMLCanvasElement, { sample, under = [], dark, turns }: Colours, color: string, finish: string | undefined) {
  const x = c.getContext('2d')!, k = c.width / W, box = around(sample.map(snug)), s = Math.min(1.3, ROOM.w / box.w, ROOM.h / box.h)
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height)
  x.setTransform(k * s, 0, 0, k * s, k * (W / 2 - s * (box.x + box.w / 2)), k * (H / 2 - s * (box.y + box.h / 2)))
  for (const i of under) paint(x, i)
  // Highlighter colours the page it lies on, and the words on it stay as dark as they were.
  x.globalCompositeOperation = under.length ? 'multiply' : 'source-over'
  for (const i of sample) { const { finish: _, ...rest } = i, it = { ...rest, color, ...(finish && { finish }), ...(dark && !turns && ownColours(finish) && !isMarker(i) && { onDark: true }) } as Item; paint(x, dark && turns ? atNight(it) : it) }
  x.globalCompositeOperation = 'source-over'
}
/** Room taken up in the picture. A highlighter’s is just what it colours, without what is kept clear round ink elsewhere. */
const snug = (i: Item): Rect => (isMarker(i) ? { x: i.pts[0], y: i.pts[1] - i.size / 2, w: i.pts[i.pts.length - 3] - i.pts[0], h: i.size } : bounds(i))
const around = (r: Rect[]): Rect => { const x = Math.min(...r.map(b => b.x)), y = Math.min(...r.map(b => b.y)); return { x, y, w: Math.max(1, Math.max(...r.map(b => b.x + b.w)) - x), h: Math.max(1, Math.max(...r.map(b => b.y + b.h)) - y) } }

/** A few letters to show a finish on: the first word of what is written, or as much of it as can be read when small. */
export function wordOf(text: string): string {
  const words = text.replace(/^\s*(#+|-|•|\*|\[[ xX]?\])\s+/gm, '').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)), one = words.find(w => /\p{L}{3}/u.test(w)) ?? words[0] ?? 'Kalam'
  const parts = [...new Intl.Segmenter().segment(one.replace(/[.,;:!?)\]]+$/, ''))].map(g => g.segment)
  return parts.length > 9 ? parts.slice(0, 8).join('') : parts.join('')
}
export const sampleText = (text: string, like: Pick<TextItem, 'font' | 'face'> & { bold?: boolean }): TextItem => ({ id: '', z: 0, layer: 'page', type: 'text', at: { x: 0, y: 0 }, text: wordOf(text), size: 26, color: '#14181f', font: like.font, ...(like.face && { face: like.face }), ...(like.bold && { bold: true as const }) })

/** The first word or so of some handwriting: whatever stands close together at the start of its first line. */
export function opening(ink: readonly Stroke[]): Stroke[] {
  const all = ink.map(i => ({ i, b: bounds(i) })), tall = Math.max(10, all.map(a => a.b.h).sort((a, b) => a - b)[all.length >> 1] ?? 10), mid = (a: { b: Rect }) => a.b.y + a.b.h / 2, top = Math.min(...all.map(mid))
  const row = all.filter(a => mid(a) < top + tall * 1.6).sort((a, b) => a.b.x - b.b.x), out: Stroke[] = []
  let right = -Infinity
  for (const a of row) { if (out.length && (a.b.x - right > tall * 0.9 || a.b.x + a.b.w - row[0].b.x > tall * 7)) break; out.push(a.i); right = Math.max(right, a.b.x + a.b.w) }
  return out
}

/** A few loops in one pen, to show what it would be like in something else. */
export function loops(pen: PenKind, size: number): Stroke {
  const pts: number[] = []
  for (let k = 0; k <= 90; k++) { const t = k / 90, a = t * 17.4 - 1.2; pts.push(t * 92 + Math.sin(a) * 13, -Math.cos(a) * 17 * (1 - t * 0.35), 0.3 + 0.5 * Math.abs(Math.sin(t * 8))) }
  return { id: '', z: 0, layer: 'page', type: 'stroke', pen, color: '', size: Math.max(5, Math.min(pen === 'nib' ? 12 : 8, size)), alpha: 1, pts, sim: false, smooth: 0.4 }
}
/** Highlighter drawn over a word, to show a finish on. */
export function swipe(size: number, word = 'Kalam'): Pick<Colours, 'sample' | 'under' | 'about'> {
  const tall = Math.max(22, Math.min(32, size))
  return {
    sample: [{ id: '', z: 0, layer: 'page', type: 'stroke', pen: 'marker', color: '', size: tall, alpha: 0.75, pts: [0, 0, 0.5, 84, 0, 0.5], sim: false, smooth: 0 }],
    under: [{ ...sampleText(word, { font: 'sans' }), size: 20, color: '#17213a', at: { x: 12, y: -14 } }], about: `highlighter ${tall} ${word}`,
  }
}

/** A round piece of the finish in hand, for a button. `bright`: as a highlighter has it. */
export function swatch(c: HTMLCanvasElement, finish: string, ink: string, bright = false) {
  const x = c.getContext('2d')!, d = c.width, cloth = bright ? brightFor(x, finish, ink, 1, d * 0.62) : clothFor(x, finish, ink, d * 0.62, d * -0.2, d * -0.1)
  x.clearRect(0, 0, d, d); x.beginPath(); x.arc(d / 2, d / 2, d / 2, 0, 7); x.fillStyle = cloth ?? ink; x.fill()
}
